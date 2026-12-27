"""Integration check with the private workbook supplied on the command line."""
import sqlite3
import sys
import tempfile
from pathlib import Path

import openpyxl

from import_diary import load
with tempfile.TemporaryDirectory() as folder:
    db = Path(folder) / "copy.sqlite"
    load(sys.argv[1], db)
    conn = sqlite3.connect(db)
    with conn:
        conn.execute("INSERT INTO workouts(id,date,title) VALUES('manual','2026-01-01','Test')")
    load(sys.argv[1], db)
    checks = dict(conn.execute("SELECT label, result FROM checks"))
    assert conn.execute("SELECT title FROM threads WHERE id=1").fetchone() == ('Первый диалог',)
    assert conn.execute("SELECT count(*) FROM workouts").fetchone()[0] == checks["Уникальные тренировки"] + 1
    assert conn.execute("SELECT count(*) FROM exercises WHERE alias_of IS NULL").fetchone()[0] == checks["Уникальные силовые упражнения"]
    assert conn.execute("PRAGMA foreign_key_check").fetchall() == []
    assert conn.execute("SELECT count(*) FROM sets WHERE assistance IS NOT NULL AND kg IS NULL").fetchone()[0] == checks["Подходы гравитрона"]
    before = list(conn.iterdump())
    book = openpyxl.load_workbook(sys.argv[1])
    book['Тренировки']['K2'] = -1
    bad = Path(folder) / 'bad.xlsx'
    book.save(bad)
    try:
        load(bad, db)
    except ValueError as exc:
        assert 'Расхождение' in str(exc)
    else:
        raise AssertionError('Expected mismatch')
    assert list(conn.iterdump()) == before
    conn.close()
    print('PASS')
