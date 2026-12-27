"""Transactional import of the FitnessOnline reconstruction v5 workbook."""
import datetime as dt
from contextlib import closing
import sqlite3
import sys
from pathlib import Path

import openpyxl

ROOT = Path(__file__).resolve().parents[1]


def value(cell):
    v = cell.value
    if isinstance(v, dt.timedelta):
        return int(v.total_seconds())
    if isinstance(v, dt.datetime):
        return v.date().isoformat()
    if isinstance(v, dt.time):
        return v.isoformat()
    return v


def load(path, target):
    book = openpyxl.load_workbook(path, data_only=True)
    target.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    db = sqlite3.connect(target)
    db.executescript((ROOT / 'db/schema.sql').read_text(encoding='utf-8'))
    counts = {}

    def insert(table, row):
        placeholders = ','.join('?' for _ in row)
        db.execute(f'INSERT INTO {table} VALUES ({placeholders})', row)
        counts[table] = counts.get(table, 0) + 1

    def rows(name):
        for cells in book[name].iter_rows(min_row=2):
            yield tuple(map(value, cells))

    with closing(db), db:
        # Only replace the workbook snapshot. Manual sessions have no source.
        db.execute('DELETE FROM sets WHERE workout_id IN (SELECT id FROM workouts WHERE source IS NOT NULL)')
        db.execute('DELETE FROM workouts WHERE source IS NOT NULL')
        for table in ('exercises', 'sources', 'checks', 'metadata'):
            db.execute(f'DELETE FROM {table}')
        for cells in book['Источники'].iter_rows(min_row=2):
            urls = [c.hyperlink.target if c.hyperlink else None for c in cells[-2:]]
            insert('sources', [*map(value, cells), *urls])
        for r in rows('Описание'):
            insert('metadata', r)
        for r in rows('Контроль'):
            insert('checks', r)
        for r in rows('Упражнения'):
            alias = int(r[3].split('№')[1]) if r[3].startswith('Псевдоним №') else None
            insert('exercises', (*r[:4], r[-1], alias))

        dates = {}
        for r in rows('Тренировки'):
            if not r[-1]:
                raise ValueError(f'Нет источника {r[0]}')
            dates[r[0]] = r[1]
            insert('workouts', (*r[:17], r[-1], None))
        for r in rows('Подходы'):
            if dates[r[1]] != r[2]:
                raise ValueError(f'Дата {r[0]}')
            multiplier = {'Вес одной гантели': 2, 'Записанный вес': 1}.get(r[9])
            volume = r[8] * multiplier * r[11] if multiplier else None
            if (multiplier, volume) != r[12:14]:
                raise ValueError(f'Тоннаж {r[0]}')
            insert('sets', (*r[:2], *r[3:5], *r[7:]))

        bad = db.execute("""
            SELECT w.id FROM workouts w LEFT JOIN sets s ON w.id=s.workout_id
            WHERE w.source IS NOT NULL GROUP BY w.id
            HAVING count(s.id) IS NOT w.set_count OR sum(s.reps) IS NOT w.reps
            OR sum(s.kg) IS NOT w.kg
        """).fetchall()
        if bad:
            raise ValueError(f'Расхождение с отчётами {bad}')
        totals = db.execute('SELECT count(*),sum(reps),sum(kg) FROM sets').fetchone()
        checks = dict(db.execute('SELECT label, result FROM checks'))
        expected = (checks['Уникальные подходы'], checks['Повторения в подходах'],
                    checks['Тоннаж в подходах, кг'])
        if len(dates) != checks['Уникальные тренировки'] or totals != expected:
            raise ValueError(f'Неполная история v5 {len(dates)}, {totals}')
    print(counts, totals)


if __name__ == '__main__':
    load(sys.argv[1], Path(sys.argv[2]) if len(sys.argv)>2 else ROOT/'.private/diary.sqlite')
