// Plain words for the names programmers use. The same list is in mltrack/report.py.
const PLAIN: Record<string, string> = {
  train_loss: 'Mistake score while practising', val_loss: 'Mistake score on new data', test_loss: 'Mistake score on new data', loss: 'Mistake score',
  accuracy: 'Right answers', train_accuracy: 'Right answers while practising', val_accuracy: 'Right answers on new data', test_accuracy: 'Right answers on new data',
  learning_rate: 'Step size', lr: 'Step size', epochs: 'Rounds of practice',
};
export const plain = (name: string) => PLAIN[name.toLowerCase()] ?? name.replaceAll('_', ' ');
export const score = (metric: string, v: unknown) => typeof v !== 'number' ? String(v ?? '-')
  : /accuracy/i.test(metric) && v >= 0 && v <= 1 ? Number((v * 100).toPrecision(4)) + '%' : String(Number(v.toPrecision(4)));
export const ago = (seconds: number) => {
  const minutes = Math.round((Date.now() / 1000 - seconds) / 60), words = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
  return minutes < 1 ? 'just now' : minutes < 60 ? words.format(-minutes, 'minute')
    : minutes < 1440 ? words.format(-Math.round(minutes / 60), 'hour') : words.format(-Math.round(minutes / 1440), 'day');
};
