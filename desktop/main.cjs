const { market, permitted } = require('./exchange.cjs')
const { app, BrowserWindow, ipcMain, clipboard, shell } = require('electron')
const { DatabaseSync } = require('node:sqlite')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const index = path.join(__dirname, '../dist/index.html')
const local = pathToFileURL(index).href
app.whenReady().then(() => {
  const db = new DatabaseSync(path.join(app.getPath('userData'), 'pocraft.sqlite'))
  db.exec('CREATE TABLE IF NOT EXISTS state (key TEXT PRIMARY KEY, value TEXT NOT NULL)')
  const win = new BrowserWindow({
    width: 1340,
    height: 910,
    minWidth: 900,
    minHeight: 670,
    backgroundColor: '#101317',
    autoHideMenuBar: true,
    icon: path.join(__dirname, '../dist/icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  })
  win.setMenu(null)
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', (e) => e.preventDefault())
  win.webContents.session.setPermissionRequestHandler((_wc, _perm, cb) => cb(false))
  ipcMain.handle('pocraft', async (e, op, arg) => {
    if (e.sender !== win.webContents || e.senderFrame.url !== local) throw Error('Untrusted frame')
    switch (op) {
      case 'load':
        return db.prepare('SELECT value FROM state WHERE key=?').get('plans')?.value || '[]'
      case 'loadBases':
        return db.prepare('SELECT value FROM state WHERE key=?').get('bases')?.value || 'null'
      case 'saveBases':
      case 'save':
        if (typeof arg !== 'string' || arg.length > 8e6) throw Error('Plan library too large')
        db.prepare('INSERT OR REPLACE INTO state VALUES (?,?)').run(
          op === 'saveBases' ? 'bases' : 'plans',
          arg,
        )
        return true
      case 'paste':
        return clipboard.readText().slice(0, 32001)
      case 'trade':
        if (
          typeof arg === 'string' &&
          /^https:\/\/www\.pathofexile\.com\/trade2\/search\/poe2\/[^?#]+\?q=/.test(arg)
        )
          await shell.openExternal(arg)
        return true
      case 'external':
        if (typeof arg !== 'string' || !permitted.test(arg)) throw Error('Unsupported address')
        await shell.openExternal(arg)
        return true
      case 'market':
        return market(db, arg)
      default:
        throw Error('Unrecognized operation')
    }
  })
  win.loadFile(index)
})
app.on('window-all-closed', () => app.quit())
