import { defineConfig } from 'vite'
import { readFileSync, writeFileSync, readdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
export default defineConfig({
  build: { assetsInlineLimit: 0 },
  plugins: [
    {
      name: 'streamer-offline',
      apply: 'build',
      closeBundle() {
        const files = readdirSync('dist', {
          recursive: true,
          withFileTypes: true,
        }).filter((f) => f.isFile() && !['sw.js', 'sun.png'].includes(f.name))
        const hash = createHash('sha256')
        const paths = files.map((f) => {
          const filename = f.parentPath + '/' + f.name
          hash.update(readFileSync(filename))
          return filename.replaceAll('\\', '/').split('dist/').pop()
        })
        writeFileSync(
          'dist/sw.js',
          readFileSync('public/sw.js', 'utf8')
            .replace('__VERSION__', hash.digest('hex').slice(0, 12))
            .replace(
              '__PRECACHE__',
              JSON.stringify(['/', ...paths.map((p) => '/' + p)]),
            ),
        )
      },
    },
  ],
})
