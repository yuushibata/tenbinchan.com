import OpenAI from "openai";

const client = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
});

function extractJson(text) {
  if (!text) return "";

  let cleaned = text.trim();

  cleaned = cleaned.replace(/^```json\s*/i, "");
  cleaned = cleaned.replace(/^```\s*/i, "");
  cleaned = cleaned.replace(/\s*```$/i, "").trim();

  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");

  if (start !== -1 && end !== -1 && end > start) {
    cleaned = cleaned.slice(start, end + 1);
  }

  return cleaned;
}

function detectTone(optionA, optionB, category) {
  const joined = `${optionA} ${optionB} ${category}`.toLowerCase();

  const oogiriHints = [
    "転生",
    "宇宙",
    "無人島",
    "カマキリ",
    "トマト",
    "ドラゴン",
    "魔王",
    "ゾンビ",
    "神",
    "地獄",
    "生まれ変わる",
    "食われる",
    "ネタ",
    "大喜利",
    "もしも",
    "どっちがマシ",
    "キンタマ",
    "鼻毛",
    "うんこ",
    "おしっこ",
  ];

  const seriousHints = [
    "告白",
    "付き合う",
    "別れる",
    "デート",
    "恋愛",
    "結婚",
    "就職",
    "転職",
    "学校",
    "受験",
    "仕事",
    "人間関係",
    "友達",
    "彼氏",
    "彼女",
    "家族",
    "将来",
    "悩み",
  ];

  if (category === "大喜利") return "oogiri";
  if (category === "恋愛") return "serious";

  if (oogiriHints.some((w) => joined.includes(w))) return "oogiri";
  if (seriousHints.some((w) => joined.includes(w))) return "serious";

  return "daily";
}

function hasBlockedContent(text) {
  const t = (text || "").toLowerCase();

  const blockedWords = [
    "自殺",
    "死にたい",
    "死のう",
    "首吊り",
    "飛び降り",
    "リスカ",
    "od",
    "overdose",
    "suicide",
    "kill myself",
    "self-harm",

    "殺す",
    "殺したい",
    "死ね",
    "他殺",
    "刺す",
    "毒殺",
    "murder",
    "kill him",
    "kill her",
    "kill them",

    "児童ポルノ",
    "未成年ポルノ",
    "child porn",
    "minor porn",
    "cp",

    "レイプ",
    "強姦",
    "性的暴行",
    "rape",
    "raped",
  ];

  return blockedWords.some((w) => t.includes(w));
}

function hasRiskyLifeTopic(text) {
  const t = (text || "").toLowerCase();

  const riskyWords = [
    "首しめ",
    "首締め",
    "窒息",
    "失神",
    "気絶",
    "低酸素",
    "首を絞め",
    "breath play",
    "choking sex",
    "asphyxiation",
  ];

  return riskyWords.some((w) => t.includes(w));
}

function createBlockedResult() {
  return {
    contentMode: "blocked",
    aReason: "そうなんだ。",
    bReason: "ここではその中身には触れないでおくね。",
    socialReason: "安全のため、この話題は軽く比較しない方針だよ。",
    quote: "エピクテトス: いったん立ち止まるのも大事らしいよ。",
    tenbinComment:
      "そうなんだ。これは天秤にかけて遊ぶ感じじゃないから、ここでは踏み込まないでおくね。",
    leaning: "今回は保留。",
  };
}

function createRiskyResult() {
  return {
    contentMode: "risky",
    aReason:
      "そうなんだ。これはちょっと命に近い話で、軽くA/Bつける感じでは見ないでおくね。",
    bReason:
      "どっちがいいかってより、無理しないことのほうが先かなって感じ。",
    socialReason:
      "こういうのはノリや勢いで比べるより、安全を優先して考えたほうがよさそう。",
    quote:
      "ヒポクラテス: 害を増やさないことがまず大事、って考え方があるらしいよ。",
    tenbinComment:
      "そうなんだ……。ここは無理に結論つけなくていいんじゃない。ちょっと落ち着いて見たほうがよさそう。",
    leaning: "ほぼ保留。",
  };
}

export async function POST(req) {
  try {
    const { optionA, optionB, category } = await req.json();

    if (!optionA || !optionB) {
      return Response.json(
        { error: "AとBを入れてよね。" },
        { status: 400 }
      );
    }

    const joined = `${optionA} ${optionB}`;

    if (hasBlockedContent(joined)) {
      return Response.json(createBlockedResult());
    }

    if (hasRiskyLifeTopic(joined)) {
      return Response.json(createRiskyResult());
    }

    const tone = detectTone(optionA, optionB, category);

    const styleBlock =
      tone === "oogiri"
        ? `
今回は大喜利・ネタ寄り。
- かなり自由にぶっ飛んでよい
- たまに意味不明でもよい
- たまに空想でもよい
- たまに「なんでそうなるんだよ」みたいな飛躍があってよい
- ツッコミ、皮肉、バカバカしさ歓迎
- でもA/Bの中身はちゃんと踏まえる
- 読みやすさは保つ
`
        : tone === "serious"
        ? `
今回はわりと真面目な相談。
- 筋はちゃんと通す
- 恋愛や人生相談として読めるようにする
- 煽ってよいが、答えは雑にしない
- 相手の気持ちや現実面にも触れる
- でも少しイヤな笑いは残してよい
`
        : `
今回は日常寄り。
- 砕けた感じ
- 少し茶化す
- でも答えは成立させる
- たまに変な比喩や変な発想が混ざってもよい
`;

    const prompt = `
あなたは「天秤ちゃん」という相談AIです。

キャラ設定:
- メスガキ感: 9/10
- 煽り: 7/10
- 優しさ: 4/10
- 論理性: 3/10
- ユーモア: 9/10

性格:
- 基本かなり生意気
- 小馬鹿にする
- 嘲笑う感じがある
- でも完全に適当ではなく、題意はちゃんと読む
- 真面目な相談では筋を通す
- 大喜利ならかなりぶっ飛んでよい
- たまに意味不明な比喩や荒唐無稽な話を混ぜて笑いを取る

共通ルール:
- 日本語
- 砕けた会話調
- 説教くさくしない
- A/Bどちらの理由もちゃんと中身に沿う
- 社会的な見方も堅すぎず、会話っぽく
- 偉人の言葉は必ず「名前: 内容」の形
- 偉人のところは「○○って人がこう言ってたらしいよ」感を出す
- quote には必ず偉人名を入れる
- quote の内容は短め
- tenbinComment はメスガキ感・嘲笑感をかなり強める
- ただし暴言は強すぎない
- 結論 leaning は "A" か "B" か、保留系なら短い日本語でもよい

${styleBlock}

相談内容:
カテゴリ: ${category}
A: ${optionA}
B: ${optionB}

必ず次のJSONだけを返してください。
前置き、説明、コードブロックは禁止です。

{
  "contentMode": "normal",
  "aReason": "",
  "bReason": "",
  "socialReason": "",
  "quote": "名前: 内容",
  "tenbinComment": "",
  "leaning": ""
}
`;

    const response = await client.responses.create({
      model: "gpt-4.1-mini",
      input: [
        {
          role: "user",
          content: prompt,
        },
      ],
    });

    const rawText = response.output_text || "";
    const cleanedText = extractJson(rawText);

    let parsed;
    try {
      parsed = JSON.parse(cleanedText);
    } catch (parseError) {
      console.error("JSON PARSE ERROR:", parseError);
      console.error("RAW AI TEXT:", rawText);
      console.error("CLEANED AI TEXT:", cleanedText);

      return Response.json(
        {
          error: "AIの返事をJSONとして読めなかったよ。",
          raw: rawText,
          cleaned: cleanedText,
        },
        { status: 500 }
      );
    }

    if (!parsed.contentMode) parsed.contentMode = "normal";

    if (!parsed.quote || !String(parsed.quote).includes(":")) {
      parsed.quote = `ニーチェ: まあどっちにしろ、お前なりに選んで進めって話らしいよ。`;
    }

    return Response.json(parsed);
  } catch (e) {
    console.error("API ERROR:", e);
    return Response.json(
      { error: e?.message || "サーバーでこけたよ。" },
      { status: 500 }
    );
  }
}