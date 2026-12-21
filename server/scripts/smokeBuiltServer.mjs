import { createServer } from 'node:net'
import { spawn } from 'node:child_process'

function getAvailablePort() {
  return new Promise((resolve, reject) => {
    const probe = createServer()
    probe.once('error', reject)
    probe.listen(0, '127.0.0.1', () => {
      const address = probe.address()
      if (!address || typeof address === 'string') {
        probe.close()
        reject(new Error('Could not allocate a local port'))
        return
      }
      probe.close(error => error ? reject(error) : resolve(address.port))
    })
  })
}

const port = await getAvailablePort()
const child = spawn(process.execPath, ['dist/index.js'], {
  env: {
    ...process.env,
    DATABASE_URL: '',
    PORT: String(port),
    NODE_ENV: 'test',
  },
  stdio: ['ignore', 'pipe', 'pipe'],
})

let output = ''
child.stdout.setEncoding('utf8').on('data', chunk => { output += chunk })
child.stderr.setEncoding('utf8').on('data', chunk => { output += chunk })

try {
  const deadline = Date.now() + 10_000
  let response
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(`Built server exited before becoming ready.\n${output}`)
    }
    try {
      response = await fetch(`http://127.0.0.1:${port}/api/health`)
      break
    } catch {
      await new Promise(resolve => setTimeout(resolve, 100))
    }
  }

  if (!response) throw new Error(`Built server did not start in time.\n${output}`)
  const body = await response.json()
  if (response.status !== 503 || body.status !== 'not_ready' || body.db !== 'unconfigured') {
    throw new Error(`Unexpected health response: HTTP ${response.status} ${JSON.stringify(body)}`)
  }

  console.log('Built server started and returned the expected unconfigured-database readiness response.')
} finally {
  child.kill('SIGTERM')
}
