// Chrome and WebKit runs use identical user paths. Some development Macs
// already have the preceding Playwright WebKit build installed.
import { chromium, webkit } from 'playwright-core'
import { existsSync } from 'node:fs'
export function launchBrowser(args = []) {
  if (process.env.WEBKIT) {
    const official = webkit.executablePath()
    const executablePath =
      process.env.WEBKIT_PATH ||
      (existsSync(official) ? official : official.replace('webkit-2405', 'webkit-2388'))
    return webkit.launch({ headless: true, executablePath })
  }
  const metal = process.platform === 'darwin' && !args.some((flag) => flag.startsWith('--use-angle='))
  return chromium.launch({
    channel: 'chrome',
    headless: true,
    args: metal ? ['--use-angle=metal', ...args] : args,
  })
}
