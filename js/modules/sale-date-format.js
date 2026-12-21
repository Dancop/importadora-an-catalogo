/**
 * Formato común para fecha comercial y momento real de registro.
 * Las marcas de tiempo se presentan en la zona horaria de Bolivia.
 */
const TIME_ZONE = 'America/La_Paz';

export function formatSaleDate(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? 'Fecha no disponible'
    : new Intl.DateTimeFormat('es-BO', { dateStyle: 'medium', timeZone: TIME_ZONE }).format(date);
}

export function formatRegistrationTimestamp(saleDate, createdAt) {
  const date = new Date(createdAt);
  if (Number.isNaN(date.getTime())) return 'Hora no disponible';
  const time = new Intl.DateTimeFormat('es-BO', { timeStyle: 'short', timeZone: TIME_ZONE }).format(date);
  const dateKey = value => {
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? null : new Intl.DateTimeFormat('en-CA', {
      year: 'numeric', month: '2-digit', day: '2-digit', timeZone: TIME_ZONE
    }).format(parsed);
  };
  if (dateKey(saleDate) === dateKey(createdAt)) return time;
  const registeredDateTime = new Intl.DateTimeFormat('es-BO', {
    day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: TIME_ZONE
  }).format(date);
  return `Registrada ${registeredDateTime}`;
}
