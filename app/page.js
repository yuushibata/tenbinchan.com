"use client";

import { useEffect, useMemo, useState } from "react";

const COMMENT_LIMIT = 15;
const COMMENT_MAX_PER_USER = 2;

function hasLink(text) {
  const t = (text || "").toLowerCase();

  return (
    t.includes("http://") ||
    t.includes("https://") ||
    t.includes("www.") ||
    t.includes(".com") ||
    t.includes(".jp") ||
    t.includes(".net") ||
    t.includes(".org")
  );
}

export default function Home() {
  const [threads, setThreads] = useState([]);

  const [expandedThreadId, setExpandedThreadId] = useState(null);

  const [filterCategory, setFilterCategory] = useState("全て");
  const [rankingMode, setRankingMode] = useState("new");

  const [showComposer, setShowComposer] = useState(false);

  const [optionA, setOptionA] = useState("");
  const [optionB, setOptionB] = useState("");
  const [category, setCategory] = useState("日常");

  const [result, setResult] = useState(null);
  const [draftThread, setDraftThread] = useState(null);

  const [commentTexts, setCommentTexts] = useState({});

  const [isLoading, setIsLoading] = useState(false);
  const [isVoteLoading, setIsVoteLoading] = useState(false);

  useEffect(() => {
    loadThreads();
  }, []);

  async function loadThreads() {
    try {
      const res = await fetch("/api/threads");
      const data = await res.json();

      if (!res.ok) return;

      const merged = await Promise.all(
        (data || []).map(async (thread) => {
          const commentRes = await fetch(
            `/api/comments?threadId=${thread.id}`
          );

          const comments = await commentRes.json();

          return {
            ...thread,
            comments: Array.isArray(comments)
              ? comments
              : [],
          };
        })
      );

      setThreads(merged);
    } catch (e) {
      console.error(e);
    }
  }

  function resetComposer() {
    setOptionA("");
    setOptionB("");
    setCategory("日常");
    setResult(null);
    setDraftThread(null);
  }

  function openComposer() {
    resetComposer();
    setShowComposer(true);
  }

  function closeComposer() {
    setShowComposer(false);
    resetComposer();
  }

  const visibleThreads = useMemo(() => {
    if (filterCategory === "全て") {
      return [...threads];
    }

    return threads.filter(
      (t) => t.category === filterCategory
    );
  }, [threads, filterCategory]);

  function getWeeklyCommentCount(thread) {
    const now = Date.now();

    const sevenDays =
      7 * 24 * 60 * 60 * 1000;

    return (thread.comments || []).filter(
      (c) => now - c.createdAt <= sevenDays
    ).length;
  }

  const sortedThreads = useMemo(() => {
    const list = [...visibleThreads];

    if (rankingMode === "new") {
      return list.sort(
        (a, b) => b.createdAt - a.createdAt
      );
    }

    return list.sort((a, b) => {
      const aScore =
        rankingMode === "weekly"
          ? getWeeklyCommentCount(a)
          : (a.comments || []).length;

      const bScore =
        rankingMode === "weekly"
          ? getWeeklyCommentCount(b)
          : (b.comments || []).length;

      if (bScore !== aScore) {
        return bScore - aScore;
      }

      return b.createdAt - a.createdAt;
    });
  }, [visibleThreads, rankingMode]);

  async function handleConsult() {
    if (
      !optionA.trim() ||
      !optionB.trim()
    ) {
      alert("AとBを両方入れてね");
      return;
    }

    if (
      hasLink(optionA) ||
      hasLink(optionB)
    ) {
      alert("リンクは貼れないよ");
      return;
    }

    try {
      setIsLoading(true);

      const res = await fetch(
        "/api/consult",
        {
          method: "POST",

          headers: {
            "Content-Type":
              "application/json",
          },

          body: JSON.stringify({
            optionA,
            optionB,
            category,
          }),
        }
      );

      const data =
        await res.json();

      if (!res.ok) {
        alert(
          data.error ||
            "AI失敗"
        );

        return;
      }

      setResult(data);

      setDraftThread({
        title:
          optionA +
          " vs " +
          optionB,

        optionA,
        optionB,
        category,

        contentMode:
          data.contentMode,

        result: data,
      });
    } catch (e) {
      console.error(e);

      alert(
        "通信失敗"
      );
    } finally {
      setIsLoading(false);
    }
  }

  async function handlePublish() {
    if (!draftThread) {
      alert(
        "まだ相談してないよ"
      );

      return;
    }

    try {
      const res = await fetch(
        "/api/threads",
        {
          method: "POST",

          headers: {
            "Content-Type":
              "application/json",
          },

          body: JSON.stringify(
            draftThread
          ),
        }
      );

      const data =
        await res.json();

      if (!res.ok) {
        alert(
          data.error ||
            "保存失敗"
        );

        return;
      }

      setThreads(
        (prev) => [
          {
            ...data,
            comments: [],
          },

          ...prev,
        ]
      );

      closeComposer();
    } catch (e) {
      console.error(e);
    }
  }

  async function toggleThread(
    thread
  ) {
    if (
      expandedThreadId ===
      thread.id
    ) {
      setExpandedThreadId(
        null
      );

      return;
    }

    try {
      const res = await fetch(
        `/api/comments?threadId=${thread.id}`
      );

      const comments =
        await res.json();

      setThreads(
        (prev) =>
          prev.map((t) =>
            t.id === thread.id
              ? {
                  ...t,
                  comments:
                    comments ||
                    [],
                }
              : t
          )
      );
    } catch (e) {}

    setExpandedThreadId(
      thread.id
    );
  }

  function getVoteTotals(
    thread
  ) {
    const a =
      thread?.votes?.A ||
      0;

    const b =
      thread?.votes?.B ||
      0;

    return {
      a,
      b,
      total: a + b,
    };
  }

  function getVotePercent(
    thread,
    side
  ) {
    const {
      a,
      b,
      total,
    } =
      getVoteTotals(
        thread
      );

    if (total === 0) {
      return 0;
    }

    const value =
      side === "A"
        ? a
        : b;

    return Math.round(
      (value / total) *
        100
    );
  }

  async function handleVote(
    thread,
    side
  ) {
    const storageKey =
      `tenbin-vote-${thread.id}`;

    if (
      localStorage.getItem(
        storageKey
      )
    ) {
      alert(
        "もう投票したよ"
      );

      return;
    }

    let aiComment =
      "ざこ〜";

    try {
      setIsVoteLoading(
        true
      );

      const aiRes =
        await fetch(
          "/api/vote-comment",
          {
            method:
              "POST",

            headers:
              {
                "Content-Type":
                  "application/json",
              },

            body: JSON.stringify(
              {
                optionA:
                  thread.optionA,

                optionB:
                  thread.optionB,

                category:
                  thread.category,

                votedSide:
                  side,

                contentMode:
                  thread.contentMode,
              }
            ),
          }
        );

      const aiData =
        await aiRes.json();

      if (
        aiRes.ok &&
        aiData.comment
      ) {
        aiComment =
          aiData.comment;
      }

      const voteRes =
        await fetch(
          "/api/votes",
          {
            method:
              "POST",

            headers:
              {
                "Content-Type":
                  "application/json",
              },

            body: JSON.stringify(
              {
                threadId:
                  thread.id,

                side,

                voteComment:
                  aiComment,
              }
            ),
          }
        );

      const voteData =
        await voteRes.json();

      if (
        !voteRes.ok
      ) {
        return;
      }

      setThreads(
        (prev) =>
          prev.map((t) =>
            t.id ===
            thread.id
              ? {
                  ...t,

                  votes:
                    voteData.votes,

                  voteComment:
                    voteData.voteComment,
                }
              : t
          )
      );

      localStorage.setItem(
        storageKey,
        side
      );
    } catch (e) {
    } finally {
      setIsVoteLoading(
        false
      );
    }
  }

  async function handleComment(
    thread
  ) {
    const text = (
      commentTexts[
        thread.id
      ] || ""
    ).trim();

    if (!text) {
      return;
    }

    if (
      hasLink(
        text
      )
    ) {
      alert(
        "リンク不可"
      );

      return;
    }

    if (
      text.length >
      COMMENT_LIMIT
    ) {
      alert(
        "15文字まで"
      );

      return;
    }

    const countKey =
      `tenbin-comment-count-${thread.id}`;

    const count =
      Number(
        localStorage.getItem(
          countKey
        ) || "0"
      );

    if (
      count >=
      COMMENT_MAX_PER_USER
    ) {
      alert(
        "2回まで"
      );

      return;
    }

    try {
      const res =
        await fetch(
          "/api/comments",
          {
            method:
              "POST",

            headers:
              {
                "Content-Type":
                  "application/json",
              },

            body: JSON.stringify(
              {
                threadId:
                  thread.id,

                text,
              }
            ),
          }
        );

      const newComment =
        await res.json();

      if (
        !res.ok
      ) {
        return;
      }

      setThreads(
        (prev) =>
          prev.map((t) =>
            t.id ===
            thread.id
              ? {
                  ...t,

                  comments:
                    [
                      newComment,

                      ...(t.comments ||
                        []),
                    ],
                }
              : t
          )
      );

      localStorage.setItem(
        countKey,
        String(
          count + 1
        )
      );

      setCommentTexts(
        (
          prev
        ) => ({
          ...prev,

          [thread.id]:
            "",
        })
      );
    } catch (e) {}
  }

  function renderResult(
    target,
    compact = false
  ) {
    if (!target) {
      return null;
    }

    return (
      <div
        style={{
          lineHeight:
            1.8,
        }}
      >
        {!compact && (
          <>
            <p>
              <strong>
                A:
              </strong>{" "}
              {
                target.aReason
              }
            </p>

            <p>
              <strong>
                B:
              </strong>{" "}
              {
                target.bReason
              }
            </p>

            <p>
              <strong>
                社会:
              </strong>{" "}
              {
                target.socialReason
              }
            </p>
          </>
        )}

        <p>
          <strong>
            天秤ちゃん:
          </strong>{" "}
          {
            target.tenbinComment
          }
        </p>

        <p>
          <strong>
            結論:
          </strong>{" "}
          {
            target.leaning
          }
        </p>
      </div>
    );
  }

  return (
    <main
      style={{
        minHeight:
          "100vh",

        background:
          "linear-gradient(180deg,#fffaf2 0%,#ffe8f0 45%,#e8f4ff 100%)",

        fontFamily:
          "sans-serif",
      }}
    >
      <div
        style={{
          maxWidth:
            1300,

          margin:
            "0 auto",

          minHeight:
            "100vh",

          display:
            "grid",

          gridTemplateColumns:
            "300px 1fr",

          gap: 20,

          padding:
            "20px 16px",
        }}
      >
        <aside
          style={{
            position:
              "sticky",

            top: 20,

            height:
              "calc(100vh - 40px)",

            background:
              "#fff",

            borderRadius:
              24,

            padding:
              18,

            border:
              "2px solid #f7d6e6",
          }}
        >
          <h1>
            天秤ちゃん.com
          </h1>

          <p>
            迷ったら、
            天秤ちゃんに相談。
          </p>

          <button
            onClick={
              openComposer
            }
            style={{
              width:
                "100%",

              marginTop:
                12,

              border:
                "none",

              background:
                "#111",

              color:
                "#fff",

              borderRadius:
                999,

              padding:
                14,

              cursor:
                "pointer",
            }}
          >
            新規
          </button>

          <div
            style={{
              marginTop:
                20,

              display:
                "flex",

              gap: 6,

              flexWrap:
                "wrap",
            }}
          >
            {[
              "全て",
              "日常",
              "恋愛",
              "哲学",
              "大喜利",
            ].map(
              (
                item
              ) => (
                <button
                  key={
                    item
                  }
                  onClick={() =>
                    setFilterCategory(
                      item
                    )
                  }
                >
                  {
                    item
                  }
                </button>
              )
            )}
          </div>
        </aside>

        <section>
          <div
            style={{
              display:
                "grid",

              gap: 16,
            }}
          >
            {sortedThreads.map(
              (
                thread
              ) => {
                const expanded =
                  expandedThreadId ===
                  thread.id;

                const voteTotal =
                  getVoteTotals(
                    thread
                  ).total;

                return (
                  <article
                    key={
                      thread.id
                    }
                    onClick={() =>
                      toggleThread(
                        thread
                      )
                    }
                    style={{
                      background:
                        "#fff",

                      borderRadius:
                        24,

                      padding:
                        20,

                      border:
                        expanded
                          ? "2px solid #ff7eb6"
                          : "1px solid #eee",

                      cursor:
                        "pointer",
                    }}
                  >
                    <div>
                      {
                        thread.category
                      }
                    </div>

                    <h2>
                      {
                        thread.optionA
                      }{" "}
                      vs{" "}
                      {
                        thread.optionB
                      }
                    </h2>

                    {renderResult(
                      thread.result,
                      !expanded
                    )}

                    <div>
                      投票{" "}
                      {
                        voteTotal
                      }{" "}
                      /
                      コメント{" "}
                      {
                        (thread.comments ||
                          [])
                          .length
                      }
                    </div>

                    {expanded && (
                      <div
                        onClick={(
                          e
                        ) =>
                          e.stopPropagation()
                        }
                        style={{
                          marginTop:
                            18,
                        }}
                      >
                        <div
                          style={{
                            display:
                              "flex",

                            gap: 8,
                          }}
                        >
                          <button
                            onClick={() =>
                              handleVote(
                                thread,
                                "A"
                              )
                            }
                            disabled={
                              isVoteLoading
                            }
                          >
                            A{" "}
                            {
                              getVotePercent(
                                thread,
                                "A"
                              )
                            }

                            %
                          </button>

                          <button
                            onClick={() =>
                              handleVote(
                                thread,
                                "B"
                              )
                            }
                            disabled={
                              isVoteLoading
                            }
                          >
                            B{" "}
                            {
                              getVotePercent(
                                thread,
                                "B"
                              )
                            }

                            %
                          </button>
                        </div>

                        {thread.voteComment && (
                          <p>
                            天秤ちゃん:{" "}
                            {
                              thread.voteComment
                            }
                          </p>
                        )}

                        <div
                          style={{
                            marginTop:
                              12,
                          }}
                        >
                          <input
                            value={
                              commentTexts[
                                thread.id
                              ] ||
                              ""
                            }
                            maxLength={
                              COMMENT_LIMIT
                            }
                            onChange={(
                              e
                            ) =>
                              setCommentTexts(
                                (
                                  prev
                                ) => ({
                                  ...prev,

                                  [thread.id]:
                                    e
                                      .target
                                      .value,
                                })
                              )
                            }
                          />

                          <button
                            onClick={() =>
                              handleComment(
                                thread
                              )
                            }
                          >
                            送信
                          </button>
                        </div>

                        <div
                          style={{
                            marginTop:
                              10,

                            display:
                              "grid",

                            gap: 8,
                          }}
                        >
                          {(
                            thread.comments ||
                            []
                          ).map(
                            (
                              comment
                            ) => (
                              <div
                                key={
                                  comment.id
                                }
                              >
                                {
                                  comment.text
                                }
                              </div>
                            )
                          )}
                        </div>
                      </div>
                    )}
                  </article>
                );
              }
            )}
          </div>
        </section>
      </div>

      {showComposer && (
        <div
          style={{
            position:
              "fixed",

            inset: 0,

            background:
              "rgba(0,0,0,0.4)",

            display:
              "flex",

            justifyContent:
              "center",

            alignItems:
              "center",

            zIndex:
              999,
          }}
        >
          <div
            style={{
              width:
                "min(900px,95vw)",

              height:
                "calc(100vh - 40px)",

              overflowY:
                "auto",

              background:
                "#fff",

              borderRadius:
                24,

              padding:
                24,
            }}
          >
            <button
              onClick={
                closeComposer
              }
            >
              閉じる
            </button>

            <h2>
              新しい相談
            </h2>

            <input
              value={
                optionA
              }
              onChange={(
                e
              ) =>
                setOptionA(
                  e.target
                    .value
                )
              }
              placeholder="A"
            />

            <input
              value={
                optionB
              }
              onChange={(
                e
              ) =>
                setOptionB(
                  e.target
                    .value
                )
              }
              placeholder="B"
            />

            <div
              style={{
                marginTop:
                  12,
              }}
            >
              {[
                "日常",
                "恋愛",
                "哲学",
                "大喜利",
              ].map(
                (
                  item
                ) => (
                  <button
                    key={
                      item
                    }
                    onClick={() =>
                      setCategory(
                        item
                      )
                    }
                  >
                    {
                      item
                    }
                  </button>
                )
              )}
            </div>

            <button
              onClick={
                handleConsult
              }
              disabled={
                isLoading
              }
              style={{
                marginTop:
                  16,
              }}
            >
              {isLoading
                ? "相談中..."
                : "天秤ちゃんに相談"}
            </button>

            {result && (
              <div
                style={{
                  marginTop:
                    20,
                }}
              >
                {renderResult(
                  result
                )}

                <button
                  onClick={
                    handlePublish
                  }
                  style={{
                    marginTop:
                      20,
                  }}
                >
                  投稿する
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </main>
  );
}