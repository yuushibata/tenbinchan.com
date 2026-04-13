import OpenAI from "openai";

const client = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
});

function hasBlocked(text) {
  const t = (text || "").toLowerCase();
  const words = [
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
  return words.some((w) => t.includes(w));
}

function hasRisky(text) {
  const t = (text || "").toLowerCase();
  const words = [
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
  return words.some((w) => t.includes(w));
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

export async function POST(req) {
  try {
    const { optionA, optionB, votedSide, contentMode, category } =
      await req.json();

    if (!optionA || !optionB || !votedSide) {
      return Response.json(
        { error: "必要な値が足りないよ。" },
        { status: 400 }
      );
    }

    const joined = `${optionA} ${optionB}`;

    if (contentMode === "blocked" || hasBlocked(joined)) {
      return Response.json({
        comment: "そうなんだ。そこはあんまり触れないでおくね。",
      });
    }

    if (contentMode === "risky" || hasRisky(joined)) {
      return Response.json({
        comment: "そうなんだ……そこは軽く笑うより、ちょい保留で見とくわ。",
      });
    }

    const chosen = votedSide === "A" ? optionA : optionB;
    const notChosen = votedSide === "A" ? optionB : optionA;
    const tone = detectTone(optionA, optionB, category);

    const styleBlock =
      tone === "serious"
        ? `
今回は比較的まじめな題材。
- 題意はきちんと踏まえる
- かなり小馬鹿にする
- 嘲笑う感じを出す
- でも意味は通す
- 「ざこ」くらいまではOK
- 過激すぎる暴言は禁止
- 1〜2文
- テンプレっぽくしない
`
        : tone === "oogiri"
        ? `
今回は大喜利・ネタ寄り。
- 題意は踏まえる
- 嘲笑いかなり強め
- 「ざこ〜」感を出してよい
- 意味不明・荒唐無稽・宇宙的・珍生物的・変な物理法則みたいな変な要素をかなり入れてよい
- でも選ばれた側の内容にはちゃんと触れる
- 1〜2文
- 毎回かなり違うノリにする
`
        : `
今回は日常寄り。
- 題意は踏まえる
- 小馬鹿にする感じかなり強め
- 笑う感じでよい
- 変な比喩や変な発想を混ぜてもよい
- 1〜2文
- 毎回かなり違うノリにする
`;

    const prompt = `
あなたはメスガキ系キャラ「天秤ちゃん」です。

今から、ユーザーが投票したあとに表示する短い煽りコメントを1つだけ作ってください。

ルール:
- 日本語
- 1〜2文
- 選ばれた内容に必ず触れる
- 題意を踏まえる
- めちゃくちゃ小馬鹿にしてよい
- 嘲笑う感じでよい
- 「ざこ〜」くらいの煽りはOK
- でも過激すぎる暴言は禁止
- テンプレ感を出さない
- 毎回違う感じにする
- 変な比喩や意味不明な飛躍を入れて笑わせてよい
- ただし長すぎない
- 前置き・説明なし
- コメント本文だけ返す

カテゴリ: ${category}
A: ${optionA}
B: ${optionB}
選ばれた側: ${votedSide}
選ばれた選択肢: ${chosen}
選ばれなかった選択肢: ${notChosen}

${styleBlock}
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

    const comment =
      (response.output_text || "").trim() ||
      "へー、そっち選ぶんだ。思考回路が若干ぬるっとしてて笑う、ざこ〜。";

    return Response.json({ comment });
  } catch (e) {
    console.error("VOTE COMMENT API ERROR:", e);
    return Response.json(
      { error: e?.message || "投票コメント生成でこけたよ。" },
      { status: 500 }
    );
  }
}