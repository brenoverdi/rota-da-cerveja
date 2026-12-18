const brasiliaDate = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit',
});

export function catalogDate(now: number) {
  return brasiliaDate.format(now);
}

export function nextCatalogMidnight(now: number) {
  const date = catalogDate(now);
  let low = Math.floor(now / 1000);
  let high = low + 26 * 3600;
  while (high - low > 1) {
    const middle = Math.floor((high + low) / 2);
    if (catalogDate(middle * 1000) === date) low = middle;
    else high = middle;
  }
  return high * 1000;
}
