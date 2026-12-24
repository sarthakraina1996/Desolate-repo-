// Mobile numbers, kept in full so that a message always goes to the right country.
// A number typed without its country gets the organisation's own.
export const COUNTRY = '91';
export function fullPhone(value, country = COUNTRY) {
  const raw = String(value ?? '').trim();
  if (!raw) return null;
  if (!/^[+\d][\d\s().-]*$/.test(raw)) throw new Error('A mobile number has only digits, like +91 98765 43210.');
  let d = raw.replace(/\D/g, '');
  if (raw.startsWith('+')) { /* the country is there */ }
  else if (d.startsWith('00')) d = d.slice(2);
  else {
    d = d.replace(/^0+/, '');
    if (!(d.startsWith(country) && d.length > 10)) d = country + d;
  }
  if (d.length < 8 || d.length > 15 || d.startsWith('0') || (d.startsWith('91') && !/^91[6-9]\d{9}$/.test(d))) throw new Error(d.startsWith('91') ? 'An Indian mobile number has ten digits and starts with 6, 7, 8 or 9.' : 'That mobile number is too short or too long.');
  return `+${d}`;
}
// For reading: +91 98765 43210.
export const showPhone = (p) => (/^\+91\d{10}$/.test(p || '') ? `+91 ${p.slice(3, 8)} ${p.slice(8)}` : p || '');
// Opens WhatsApp with the words written, for the person to send. Without a number they choose the chat.
export const whatsApp = (text, phone) => `https://wa.me/${phone ? phone.replace(/\D/g, '') : ''}?text=${encodeURIComponent(text)}`;
