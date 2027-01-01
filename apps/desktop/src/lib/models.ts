export const models = {
  max5c: 'HiTune Max5c', max5: 'HiTune Max5', max5s: 'HiTune Max5s',
  x5: 'HiTune X5', x6: 'HiTune X6', other: 'Other headphones',
};
export type Model = keyof typeof models;
export const colors = { Graphite: '#292a2e', Ivory: '#e6dfd0', Silver: '#939da9', Navy: '#34486a', Mint: '#8acdb0' };
export type Finish = keyof typeof colors;
export type Profile = { model: Model; finish: Finish; address?: string };
const key = 'studio.headphones.v1';
export function loadProfile(model?: Model): Profile | null {
  try {
    const data = JSON.parse(localStorage.getItem(key) ?? '{}');
    const id = model ?? data.model;
    const finish = data.finishes?.[id];
    if (typeof id === 'string' && Object.hasOwn(models, id) && typeof finish === 'string' && Object.hasOwn(colors, finish)) {
      const address = !model && typeof data.address === 'string' && /^([0-9A-F]{2}:){5}[0-9A-F]{2}$/.test(data.address) ? data.address : undefined;
      return { model: id as Model, finish: finish as Finish, address };
    }
  } catch { /* Start setup if storage is unavailable or corrupt. */ }
  return null;
}
export function saveProfile({ model, finish, address }: Profile) {
  const finishes = Object.fromEntries(Object.keys(models).map(id => [id, loadProfile(id as Model)?.finish]));
  localStorage.setItem(key, JSON.stringify({ model, address, finishes: { ...finishes, [model]: finish } }));
}
export function identify(name: string): Model | undefined {
  if (!/ugreen|hi[ -]?tune/i.test(name)) return;
  const token = name.match(/(?:^|[^a-z0-9]|hitune|ugreen)(max[ -]?5[cs]?|x[ -]?[56]|hp20[23])(?![a-z0-9]|[ -]+(?:pro|plus|se)\b)/i)?.[1]?.toLowerCase().replace(/[ -]/g, '');
  if (token === 'hp203') return 'max5c';
  if (token === 'hp202') return 'max5';
  if (token && Object.hasOwn(models, token)) return token as Model;
}
