const BASE = 'https://generativelanguage.googleapis.com/v1beta/models';
export const DEFAULT_MODEL = 'gemini-flash-latest';

type Part = { text: string } | { inline_data: { mime_type: string; data: string } };

async function generate(apiKey: string, model: string, parts: Part[]): Promise<string> {
  let res: Response;
  try {
    res = await fetch(`${BASE}/${encodeURIComponent(model || DEFAULT_MODEL)}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify({ contents: [{ parts }] })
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
