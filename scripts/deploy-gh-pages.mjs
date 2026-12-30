import { spawnSync } from 'node:child_process'
import { cpSync, mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(fileURLToPath(new URL('..', import.meta.url)))
const repo = 'https://github.com/JACKIE-JIANGDONGREN/skyguard-patrol-demo.git'
const site = 'https://jackie-jiangdongren.github.io/skyguard-patrol-demo/'

function run(cmd, args, opts = {}) {
  const isWin = process.platform === 'win32'
  const res = spawnSync(
    isWin ? [cmd, ...args].map((a) => (/[\s"]/.test(a) ? `"${a.replace(/"/g, '\\"')}"` : a)).join(' ') : cmd,
    isWin ? [] : args,
    {
      stdio: 'inherit',
      shell: isWin,
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
      ...opts,
    },
  )
  if (res.status !== 0) {
    throw new Error(`${cmd} ${args.join(' ')} failed with code ${res.status}`)
  }
}

console.log('1/3 构建 GitHub Pages 产物 ...')
run('npm', ['run', 'build:gh'], { cwd: root })

const staging = mkdtempSync(join(tmpdir(), 'skyguard-gh-'))
try {
  console.log('2/3 拉取远端分支并写入构建产物 ...')
  run('git', ['clone', '--depth', '1', '--branch', 'main', repo, staging])
  for (const entry of readdirSync(staging)) {
    if (entry !== '.git') rmSync(join(staging, entry), { recursive: true, force: true })
  }
  cpSync(join(root, 'dist'), staging, { recursive: true })

  run('git', ['add', '-A'], { cwd: staging })
  const diff = spawnSync('git', ['diff', '--cached', '--quiet'], { cwd: staging })
  if (diff.status === 0) {
    console.log('产物无变化，无需推送。')
  } else if (diff.status === 1) {
    console.log('3/3 提交并推送到 main 分支 ...')
    run('git', ['commit', '-m', `Deploy SkyGuard site ${new Date().toISOString()}`], { cwd: staging })
    run('git', ['push', 'origin', 'main'], { cwd: staging })
  } else {
    throw new Error(`git diff --cached failed with code ${diff.status}`)
  }
} finally {
  rmSync(staging, { recursive: true, force: true })
}

console.log(`完成，稍候片刻即可访问: ${site}`)
