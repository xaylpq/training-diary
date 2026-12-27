if ('serviceWorker' in navigator && isSecureContext)
  navigator.serviceWorker
    .register('/sw.js')
    .catch(() => console.warn('Недоступен экран без сети'))
