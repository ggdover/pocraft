const linux = process.platform === 'linux'
const p = require('node:child_process').spawn(
  linux ? './run-linux.sh' : require('electron'),
  linux ? [] : ['.'],
  { stdio: 'inherit' },
)
p.on('exit', (code) => (process.exitCode = code ?? 1))
