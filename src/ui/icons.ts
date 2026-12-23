const icons = {
  // GitHub Octicons, mark-github-24. See public/octicons-LICENSE.txt.
  github:
    '<path fill="currentColor" stroke="none" d="M10.226 17.284c-2.965-.36-5.054-2.493-5.054-5.256 0-1.123.404-2.336 1.078-3.144-.292-.741-.247-2.314.09-2.965.898-.112 2.111.36 2.83 1.01.853-.269 1.752-.404 2.853-.404 1.1 0 1.999.135 2.807.382.696-.629 1.932-1.1 2.83-.988.315.606.36 2.179.067 2.942.72.854 1.101 2 1.101 3.167 0 2.763-2.089 4.852-5.098 5.234.763.494 1.28 1.572 1.28 2.807v2.336c0 .674.561 1.056 1.235.786 4.066-1.55 7.255-5.615 7.255-10.646C23.5 6.188 18.334 1 11.978 1 5.62 1 .5 6.188.5 12.545c0 4.986 3.167 9.12 7.435 10.669.606.225 1.19-.18 1.19-.786V20.63a2.9 2.9 0 0 1-1.078.224c-1.483 0-2.359-.808-2.987-2.313-.247-.607-.517-.966-1.034-1.033-.27-.023-.359-.135-.359-.27 0-.27.45-.471.898-.471.652 0 1.213.404 1.797 1.235.45.651.921.943 1.483.943.561 0 .92-.202 1.437-.719.382-.381.674-.718.944-.943"/>',
  tagArrow: '<path fill="currentColor" stroke-width="1.5" d="M8 2h8v8h5l-9 11-9-11h5Z"/>',
  tag: '<circle cx="12" cy="12" r="8"/><path d="M12 1v5m0 12v5M1 12h5m12 0h5"/><circle cx="12" cy="12" r="2.25" fill="currentColor"/>',
  history: '<path d="M3 5v5h5M3.5 10a9 9 0 1 1 1 6M12 7v5l3.5 2"/>',
  bolt: '<path d="M14.5 2 4 14h7l-1.5 8L20 10h-7z" fill="currentColor"/>',
  wheel:
    '<circle cx="12" cy="12" r="9.5"/><circle cx="12" cy="12.5" r="2.25"/><path d="M3 10q9-3 18 0M3 12l6 2 1.75 7M21 12l-6 2-1.75 7"/>',
  loop: '<path d="M2 20C8 20 18 13 18 8a6 6 0 0 0-12 0c0 5 10 12 16 12m-3-4 3 4-4 2"/>',
  view: '<path d="M2 12C7 3 17 3 22 12C17 21 7 21 2 12Z"/><circle cx="12" cy="12" r="3.5"/>',
  wiper: '<path d="M2 7Q12 1 22 7l-3.5 10Q12 14 5.5 17Z"/><path d="m12 20 5-11" stroke-width="2.75"/>',
  friends:
    '<circle cx="9" cy="8" r="3.5"/><path d="M2 20v-1.5c0-6 14-6 14 0V20M16 4.8a3.4 3.4 0 0 1 0 6.5M18 14c3 .4 4 2 4 5"/>',
  share: '<path d="M12 15V2m-5 5 5-5 5 5M6 10H4v11h16V10h-2"/>',
  skip: '<path d="m5 5 10 7-10 7Z" fill="currentColor"/><path d="M19 5v14" stroke-width="3"/>',
  mute: '<path d="M11 4 5 9H2v6h3l6 5zM16 9l6 6m0-6-6 6"/>',
  sound: '<path d="M11 4 5 9H2v6h3l6 5zM15 8q4 4 0 8m3-11q7 7 0 14"/>',
  pause: '<path stroke-width="4" d="M8 5v14m8-14v14"/>',
  gear: '<circle cx="12" cy="12" r="3.3"/><path d="m10 2-.8 2.4-2 .9-2.3-.9-2.2 3.8 1.9 1.9v3.7l-1.9 2 2.2 3.8 2.3-.9 2 .9.8 2.4h4l.8-2.4 2-.9 2.3.9 2.2-3.8-1.9-2v-3.7l1.9-1.9-2.2-3.8-2.3.9-2-.9L14 2Z"/>',
  keys: '<rect x="1" y="5" width="22" height="14" rx="3"/><path d="M5 9h.1M9 9h.1M13 9h.1M17 9h.1M6 12h.1M10 12h.1M14 12h.1M18 12h.1M8 15h8"/>',
  flag: '<path d="M4 22V3m0 1c6-5 10 4 17-1v12c-7 5-11-4-17 1"/><path fill="currentColor" stroke="none" d="M4 4q2-2 4-1v4q-2-1-4 1zm8 0 4 1v4l-4-1zm5 5 4-2v4l-4 2zm-9-2 4 1v4l-4-1zm-4 5 4-1v4l-4 1zm8 0 4 1v4l-4-1z"/>',
  compass: '<circle cx="12" cy="12" r="9.5"/><path d="m17 7-3 7-7 3 3-7z"/><circle cx="12" cy="12" r=".6"/>',
  arrow: '<path d="m9 5 7 7-7 7"/>',
  next: '<path stroke-width="3" d="m4 5 6 7-6 7M14 5l6 7-6 7"/>',
  down: '<path d="m5 9 7 7 7-7"/>',
  close: '<path d="M5 5l14 14M19 5 5 19"/>',
  map: '<path d="M2 6l7-3 6 3 7-3v15l-7 3-6-3-7 3zM9 3v15m6-12v15"/>',
  garage: '<path d="m2 9 10-6 10 6v12h-4V10H6v11H2zM7 14h10M7 18h10"/>',
  pin: '<path d="M20 10c0 6-8 12-8 12S4 16 4 10A8 8 0 1 1 20 10Z"/><circle cx="12" cy="10" r="2.5"/>',
  play: '<path d="m6 4 13 8-13 8Z" fill="currentColor"/>',
  reset: '<path d="M4 10a8.4 8.4 0 1 1 .4 6M4 4v6h6"/>',
  camera:
    '<rect x="2" y="6" width="20" height="15" rx="3"/><circle cx="12" cy="13" r="4"/><path d="m8 6 2-3h4l2 3"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>',
  rain: '<path d="M6 15a4.5 4.5 0 0 1 .7-9A6 6 0 0 1 18 8a4 4 0 0 1 0 7M9 13l-2 6m6-6-3 9m7-9-2 6"/>',
  turn: '<path d="M6 21v-7q0-6 6-6h8m-5-5 5 5-5 5" stroke-width="3"/>',
  straight: '<path d="M12 21V4m-7 7 7-7 7 7" stroke-width="3"/>',
  fork: '<path d="M12 21v-7L3 5m0 6V5h6M12 14l9-9m-6 0h6v6" stroke-width="2.6"/>',
  uturn: '<path d="M18 21V9a6 6 0 0 0-12 0v8m-4-4 4 4 4-4" stroke-width="3"/>',
  tire: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4"/><path d="m5 5 3 3m8 8 3 3M5 19l3-3m8-8 3-3"/>',
  star: '<path fill="currentColor" d="M12 2l3 6.3 7 .9-5.1 4.9 1.3 7L12 18l-6.2 3.1 1.3-7L2 9.2l7-.9Z"/>',
  check: '<path d="M4 13l6 6 10-13" stroke-width="3.5"/>',
  trophy: '<path d="M6 3h12v6c0 10-12 10-12 0ZM6 6H2q0 6 5 6m11-6h4q0 6-5 6m-5 5v4m-5 0h10"/>',
}
export type Icon = keyof typeof icons
export function icon(name: Icon, css = '') {
  return (
    '<svg aria-hidden="true" class="' +
    css +
    '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2.1">' +
    icons[name] +
    '</svg>'
  )
}
