// Share a stock sheet: native share sheet on phones (and browsers that support it), otherwise copy the link.
import { Platform, Share } from 'react-native';

export async function shareAsset(ticker: string, name: string, id: string, lang: string): Promise<'shared' | 'copied' | null> {
  const url = `https://chart-boursafrikia.com/asset/${encodeURIComponent(id)}`;
  const text = lang === 'fr' ? `${name} (${ticker}) : cours, analyse IA et consensus sur Chart-BoursafrikIA` : `${name} (${ticker}): price, AI analysis and consensus on Chart-BoursafrikIA`;
  try {
    if (Platform.OS !== 'web') { await Share.share({ message: `${text}\n${url}`, url }); return 'shared'; }
    const nav = globalThis.navigator as Navigator | undefined;
    if (nav?.share) { await nav.share({ title: `${ticker} · Chart-BoursafrikIA`, text, url }); return 'shared'; }
    if (nav?.clipboard) { await nav.clipboard.writeText(url); return 'copied'; }
  } catch { /* cancelled by the user */ }
  return null;
}
