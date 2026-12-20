import { getSetting, setSetting } from '../db';

const BASE = 'https://generativelanguage.googleapis.com/v1beta/models';
export const DEFAULT_MODEL = 'gemini-flash-latest';

type Part = { text: string } | { inline_data: { mime_type: string; data: string } };

/** 無料枠の目安として、この端末から行ったAI呼び出し回数を日ごとに数える(上限そのものはGoogle側の設定に従う) */
export interface GeminiUsage { date: string; count: number }
const today = () => new Date().toISOString().slice(0, 10);
export async function getGeminiUsage(): Promise<GeminiUsage> {
  const u = await getSetting<GeminiUsage>('geminiUsage', { date: today(), count: 0 });
  return u.date === today() ? u : { date: today(), count: 0 };
}
async function countCall() {
  try { const u = await getGeminiUsage(); await setSetting('geminiUsage', { date: u.date, count: u.count + 1 }); } catch { /* 数えられなくても処理は続ける */ }
}

async function generate(apiKey: string, model: string, parts: Part[], json = false): Promise<string> {
  let res: Response;
  try {
    res = await fetch(`${BASE}/${encodeURIComponent(model || DEFAULT_MODEL)}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify({ contents: [{ parts }], ...(json ? { generationConfig: { responseMimeType: 'application/json' } } : {}) })
    });
  } catch {
    throw new Error('通信に失敗しました。インターネット接続を確認してください。');
  }
  if (!res.ok) {
    let msg = '';
    try { msg = (await res.json())?.error?.message ?? ''; } catch { /* ignore */ }
    if (res.status === 400 && /API key/i.test(msg)) throw new Error('APIキーが正しくありません。コピーし直して再度お試しください。');
    if (res.status === 401 || res.status === 403) throw new Error('APIキーが無効、または権限がありません。(' + res.status + ')');
    if (res.status === 404) throw new Error('モデル名が見つかりません。設定のモデル名を確認してください。');
    if (res.status === 429) throw new Error('無料枠の利用上限に達しました。しばらく待ってから再度お試しください。');
    throw new Error(`Gemini APIエラー (${res.status}) ${msg}`);
  }
  void countCall();
  const data = await res.json();
  const text = (data?.candidates?.[0]?.content?.parts ?? []).map((p: { text?: string }) => p.text ?? '').join('');
  if (!text.trim()) {
    const reason = data?.promptFeedback?.blockReason;
    throw new Error(reason ? `結果が返されませんでした (${reason})` : '文字が認識できませんでした。範囲を変えて再度お試しください。');
  }
  return text.trim();
}

export function testConnection(apiKey: string, model: string) {
  return generate(apiKey, model, [{ text: '「OK」とだけ返答してください。' }]);
}

export function ocrImage(apiKey: string, model: string, base64Png: string) {
  const prompt =
    'この画像に含まれる手書き・印刷文字を正確に文字起こししてください。日本語・英数字・数式が混在することがあります。' +
    '改行や箇条書きの構造は保ち、説明や前置き、コードブロック記号は付けず、文字起こし結果のみを出力してください。';
  return generate(apiKey, model, [{ text: prompt }, { inline_data: { mime_type: 'image/png', data: base64Png } }]);
}

export interface CardDraft { front: string; back: string }

const CARD_RULES =
  '日本語の暗記用フラッシュカードを作ります。重要な用語・定義・手順・因果関係から、1枚につき1つの事実だけを問う「表(問題)」と「裏(答え)」を作ってください。' +
  '表は短い質問文、裏は簡潔な答え(長くても2文)。重複や自明な内容は避け、元の内容に無いことは書かないでください。' +
  '出力は次の形式のJSON配列のみ(説明文やコードブロック記号なし): [{"front":"質問","back":"答え"}]';

/** AIの返答(JSON配列)をカード案に変換。余計な前後の文字やコードブロックがあっても読み取る */
export function parseCardDrafts(raw: string, max: number): CardDraft[] {
  let t = raw.trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
  const a = t.indexOf('['), b = t.lastIndexOf(']');
  if (a >= 0 && b > a) t = t.slice(a, b + 1);
  let arr: unknown;
  try { arr = JSON.parse(t); } catch { throw new Error('AIの返答を読み取れませんでした。もう一度お試しください。'); }
  if (!Array.isArray(arr)) throw new Error('AIの返答を読み取れませんでした。もう一度お試しください。');
  const out: CardDraft[] = [];
  for (const x of arr) {
    const o = x as { front?: unknown; back?: unknown };
    const front = typeof o?.front === 'string' ? o.front.trim() : '';
    const back = typeof o?.back === 'string' ? o.back.trim() : '';
    if (front && back) out.push({ front: front.slice(0, 400), back: back.slice(0, 800) });
    if (out.length >= max) break;
  }
  if (!out.length) throw new Error('カードにできる内容が見つかりませんでした。範囲を変えて再度お試しください。');
  return out;
}

export async function generateCardsFromText(apiKey: string, model: string, text: string, count: number): Promise<CardDraft[]> {
  const body = text.length > 12000 ? text.slice(0, 12000) : text;
  const raw = await generate(apiKey, model, [{ text: `${CARD_RULES}\n最大${count}枚。\n\n【元の内容】\n${body}` }], true);
  return parseCardDrafts(raw, count);
}

export async function generateCardsFromImage(apiKey: string, model: string, base64Png: string, count: number): Promise<CardDraft[]> {
  const raw = await generate(apiKey, model, [
    { text: `${CARD_RULES}\n最大${count}枚。次の画像(手書きや印刷のノート)の内容から作ってください。` },
    { inline_data: { mime_type: 'image/png', data: base64Png } }
  ], true);
  return parseCardDrafts(raw, count);
}
