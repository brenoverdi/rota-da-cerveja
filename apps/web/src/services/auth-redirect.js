export function authDestination(value) {
  return typeof value === 'string' && /^\/(?![/\\])/.test(value) && !value.includes('\\') ? value : '/conta'
}
