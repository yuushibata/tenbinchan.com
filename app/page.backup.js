"use client";

import { useEffect, useMemo, useRef, useState } from "react";

const THREADS_PER_PAGE = 10;
const COMMENT_LIMIT = 15;
const COMMENT_MAX_PER_USER = 2;

const COMMENT_LANES = 10;
const TRAVEL_SECONDS = 12;
const REPEAT_DELAY_SECONDS = 10;
const LANE_HEIGHT = 42;

function hasLink(text) {
  const t = (text || "").toLowerCase();
  return (
    t.includes("http://") ||
    t.includes("https://") ||
    t.includes("www.") ||
    t.includes(".com") ||
    t.includes(".jp") ||
    t.includes(".net") ||
    t.includes(".org") ||
    t.includes("discord.gg") ||
    t.includes("x.com/") ||
    t.includes("twitter.com/")
  );
}

export default function Home() {
  const [optionA, setOptionA] = useState("");
  const [optionB, setOptionB] = useState("");
  const [result, setResult] = useState(null);

  const [threads, setThreads] = useState([]);
  const [selectedThreadId, setSelectedThreadId] = useState(null);

  const [category, setCategory] = useState("日常");
  const [filterCategory, setFilterCategory] = useState("全て");
  const [rankingMode, setRankingMode] = useState("new");

  const [currentPage, setCurrentPage] = useState(1);

  const [commentText, setCommentText] = useState("");
  const [showFlyingComments, setShowFlyingComments] = useState(true);
  const [isLoading, setIsLoading] = useState(false);
  const [isVoteLoading, setIsVoteLoading] = useState(false);
  const [draftThread, setDraftThread] = useState(null);

  const commentCycleRef = useRef(0);
  const [, forceRender] = useState(0);

  const selectedThread = useMemo(() => {
    return threads.find((t) => t.id === selectedThreadId) || null;
  }, [threads, selectedThreadId]);

  const getWeeklyCommentCount = (thread) => {
    const now = Date.now();
    const sevenDays = 7 * 24 * 60 * 60 * 1000;
    return thread.comments.filter((c) => now - c.createdAt <= sevenDays).length;
  };

  const getVoteTotals = (thread) => {
    const aVotes = thread?.votes?.A || 0;
    const bVotes = thread?.votes?.B || 0;
    const total = aVotes + bVotes;
    return { aVotes, bVotes, total };
  };

  const getVotePercent = (thread, side) => {
    const { aVotes, bVotes, total } = getVoteTotals(thread);
    if (total === 0) return 0;
    const value = side === "A" ? aVotes : bVotes;
    return Math.round((value / total) * 100);
  };

  const visibleThreads = useMemo(() => {
    if (filterCategory === "全て") return [...threads];
    return threads.filter((t) => t.category === filterCategory);
  }, [threads, filterCategory]);

  const sortedFilteredThreads = useMemo(() => {
    const list = [...visibleThreads];

    if (rankingMode === "new") {
      list.sort((a, b) => b.createdAt - a.createdAt);
      return list;
    }

    list.sort((a, b) => {
      const aScore =
        rankingMode === "weekly" ? getWeeklyCommentCount(a) : a.comments.length;
      const bScore =
        rankingMode === "weekly" ? getWeeklyCommentCount(b) : b.comments.length;

      if (bScore !== aScore) return bScore - aScore;
      return b.createdAt - a.createdAt;
    });

    return list;
  }, [visibleThreads, rankingMode]);

  const totalPages = Math.max(
    1,
    Math.ceil(sortedFilteredThreads.length / THREADS_PER_PAGE)
  );

  const paginatedThreads = useMemo(() => {
    const start = (currentPage - 1) * THREADS_PER_PAGE;
    const end = start + THREADS_PER_PAGE;
    return sortedFilteredThreads.slice(start, end);
  }, [sortedFilteredThreads, currentPage]);

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(1);
    }
  }, [currentPage, totalPages]);

  useEffect(() => {
    if (!showFlyingComments) return;
    if (!selectedThread || selectedThread.comments.length === 0) return;

    const intervalMs = (TRAVEL_SECONDS + REPEAT_DELAY_SECONDS) * 1000;

    const interval = setInterval(() => {
      commentCycleRef.current += 1;
      forceRender((v) => v + 1);
    }, intervalMs);

    return () => clearInterval(interval);
  }, [selectedThread, showFlyingComments]);

  const handleConsult = async () => {
    if (!optionA.trim() || !optionB.trim()) {
      alert("AとBを両方入れてね");
      return;
    }

    if (hasLink(optionA) || hasLink(optionB)) {
      alert("リンクは貼れないよ。");
      return;
    }

    try {
      setIsLoading(true);

      const res = await fetch("/api/consult", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          optionA,
          optionB,
          category,
        }),
      });

      const rawText = await res.text();
      let data;

      try {
        data = JSON.parse(rawText);
      } catch (parseError) {
        console.error("CLIENT JSON PARSE ERROR:", parseError);
        console.error("RAW RESPONSE:", rawText);
        alert("AIの返り方が変だったよ。ターミナル見て。");
        return;
      }

      if (!res.ok) {
        console.error("API ERROR:", data);
        alert(data.error || "AIの取得に失敗したよ");
        return;
      }

      const draftId = Date.now();

      const newDraft = {
        id: draftId,
        title: `${optionA} vs ${optionB}`,
        optionA,
        optionB,
        category,
        contentMode: data.contentMode || "normal",
        result: data,
        comments: [],
        votes: { A: 0, B: 0 },
        voteComment: "",
        createdAt: Date.now(),
        updatedAtText: new Date().toLocaleString("ja-JP"),
        isPublished: false,
      };

      setDraftThread(newDraft);
      setSelectedThreadId(null);
      setResult(data);
      setCommentText("");
      setCurrentPage(1);
      commentCycleRef.current = 0;
      forceRender((v) => v + 1);
    } catch (error) {
      console.error("FETCH ERROR:", error);
      alert(`通信エラーが起きたよ: ${error.message}`);
    } finally {
      setIsLoading(false);
    }
  };

  const handlePublish = () => {
    if (!draftThread) {
      alert("まだ投稿する相談結果がないよ。");
      return;
    }

    const publishedThread = {
      ...draftThread,
      isPublished: true,
    };

    setThreads((prev) => [publishedThread, ...prev]);
    setSelectedThreadId(publishedThread.id);
    setOptionA(publishedThread.optionA);
    setOptionB(publishedThread.optionB);
    setCategory(publishedThread.category);
    setResult(publishedThread.result);
    setDraftThread(null);
  };

  const openThread = (thread) => {
    setSelectedThreadId(thread.id);
    setOptionA(thread.optionA);
    setOptionB(thread.optionB);
    setCategory(thread.category);
    setResult(thread.result);
    setCommentText("");
    commentCycleRef.current = 0;
    forceRender((v) => v + 1);
  };

  const handleVote = async (side) => {
    if (!selectedThread) return;

    const storageKey = `tenbin-vote-${selectedThread.id}`;
    const voted = localStorage.getItem(storageKey);

    if (voted) {
      alert("このスレではもう投票したでしょ。欲張らないの。");
      return;
    }

    let aiComment = "へー、そっちなんだ。まあ君っぽくて笑う。";

    try {
      setIsVoteLoading(true);

      const res = await fetch("/api/vote-comment", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          optionA: selectedThread.optionA,
          optionB: selectedThread.optionB,
          category: selectedThread.category,
          votedSide: side,
          contentMode: selectedThread.contentMode,
        }),
      });

      const data = await res.json();

      if (res.ok && data?.comment) {
        aiComment = data.comment.trim();
      }
    } catch (error) {
      console.error("VOTE COMMENT FETCH ERROR:", error);
    } finally {
      setIsVoteLoading(false);
    }

    setThreads((prev) =>
      prev.map((thread) =>
        thread.id === selectedThread.id
          ? {
              ...thread,
              votes: {
                ...thread.votes,
                [side]: (thread.votes?.[side] || 0) + 1,
              },
              voteComment: aiComment,
              updatedAtText: new Date().toLocaleString("ja-JP"),
            }
          : thread
      )
    );

    localStorage.setItem(storageKey, side);
  };

  const getMyVote = () => {
    if (!selectedThread) return null;
    return localStorage.getItem(`tenbin-vote-${selectedThread.id}`);
  };

  const shareToX = () => {
    const baseText = result
      ? `天秤ちゃん.comで相談したよ
【${category}】
A: ${optionA}
B: ${optionB}
${result.leaning}`
      : `天秤ちゃん.comで迷いを相談中！`;

    const url = `https://twitter.com/intent/tweet?text=${encodeURIComponent(
      baseText
    )}`;
    window.open(url, "_blank");
  };

  const clearCurrent = () => {
    setOptionA("");
    setOptionB("");
    setResult(null);
    setSelectedThreadId(null);
    setCategory("日常");
    setCommentText("");
    setDraftThread(null);
    commentCycleRef.current = 0;
    forceRender((v) => v + 1);
  };

  const handleAddComment = () => {
    if (!selectedThread) {
      alert("先に投稿済みのスレッドを選んでね");
      return;
    }

    const trimmed = commentText.trim();

    if (!trimmed) {
      alert("コメントを書いてね");
      return;
    }

    if (hasLink(trimmed)) {
      alert("コメントにリンクは貼れないよ。");
      return;
    }

    if (trimmed.length > COMMENT_LIMIT) {
      alert(`コメントは${COMMENT_LIMIT}文字までだよ`);
      return;
    }

    const storageKey = `tenbin-comment-count-${selectedThread.id}`;
    const currentCount = Number(localStorage.getItem(storageKey) || "0");

    if (currentCount >= COMMENT_MAX_PER_USER) {
      alert("このスレには2回までコメントできるよ");
      return;
    }

    const newComment = {
      id: Date.now(),
      text: trimmed,
      createdAt: Date.now(),
    };

    setThreads((prev) =>
      prev.map((thread) =>
        thread.id === selectedThread.id
          ? {
              ...thread,
              comments: [newComment, ...thread.comments],
              updatedAtText: new Date().toLocaleString("ja-JP"),
            }
          : thread
      )
    );

    localStorage.setItem(storageKey, String(currentCount + 1));
    setCommentText("");
    commentCycleRef.current += 1;
    forceRender((v) => v + 1);
  };

  const flyingComments = useMemo(() => {
    if (!selectedThread) return [];

    const comments = selectedThread.comments;
    if (comments.length === 0) return [];

    return comments.map((comment, index) => {
      const lane = index % COMMENT_LANES;
      const delay = index * 1.6;
      const top = 90 + lane * LANE_HEIGHT;

      return {
        ...comment,
        lane,
        top,
        delay,
        cycleKey: `${comment.id}-${commentCycleRef.current}`,
      };
    });
  }, [selectedThread, selectedThread?.comments, selectedThreadId]);

  const myVote = getMyVote();
  const selectedVoteA = selectedThread ? getVotePercent(selectedThread, "A") : 0;
  const selectedVoteB = selectedThread ? getVotePercent(selectedThread, "B") : 0;
  const selectedVoteTotal = selectedThread
    ? getVoteTotals(selectedThread).total
    : 0;

  const quoteName =
    result?.quote?.includes(":") ? result.quote.split(":")[0].trim() : "";
  const quoteBody =
    result?.quote?.includes(":")
      ? result.quote.split(":").slice(1).join(":").trim()
      : result?.quote || "";

  const hasDraft = !!draftThread;

  return (
    <main
      style={{
        minHeight: "100vh",
        background:
          "linear-gradient(180deg, #fffaf2 0%, #ffe8f0 45%, #e8f4ff 100%)",
        padding: "24px 16px",
        fontFamily: "sans-serif",
        color: "#111",
      }}
    >
      <style>{`
        .right-panel {
          position: relative;
          overflow: hidden;
        }

        .flying-comment {
          position: absolute;
          right: -260px;
          white-space: nowrap;
          padding: 0;
          border-radius: 0;
          background: transparent;
          border: none;
          box-shadow: none;
          font-size: 20px;
          font-weight: 700;
          color: #111;
          text-shadow: 0 1px 2px rgba(255,255,255,0.85);
          z-index: 30;
          pointer-events: none;
          animation-name: flyComment;
          animation-timing-function: linear;
          animation-fill-mode: forwards;
        }

        @keyframes flyComment {
          from {
            transform: translateX(0);
          }
          to {
            transform: translateX(calc(-100vw - 520px));
          }
        }
      `}</style>

      <div
        style={{
          maxWidth: 1250,
          margin: "0 auto",
          display: "grid",
          gridTemplateColumns: "300px 1fr",
          gap: 20,
        }}
      >
        <aside
          style={{
            background: "#ffffff",
            borderRadius: 24,
            padding: 18,
            boxShadow: "0 10px 30px rgba(0,0,0,0.08)",
            border: "2px solid #f7d6e6",
            height: "fit-content",
            position: "sticky",
            top: 20,
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              marginBottom: 10,
            }}
          >
            <h2 style={{ margin: 0, fontSize: 20, color: "#111" }}>スレ一覧</h2>
            <button
              onClick={clearCurrent}
              style={{
                border: "none",
                background: "#111",
                color: "#fff",
                borderRadius: 999,
                padding: "8px 12px",
                cursor: "pointer",
                fontSize: 12,
              }}
            >
              新規
            </button>
          </div>

          <div
            style={{
              display: "flex",
              gap: 6,
              flexWrap: "wrap",
              marginBottom: 10,
            }}
          >
            {["全て", "日常", "恋愛", "哲学", "大喜利"].map((item) => (
              <button
                key={item}
                onClick={() => {
                  setFilterCategory(item);
                  setCurrentPage(1);
                }}
                style={{
                  border:
                    filterCategory === item
                      ? "1px solid #ff7eb6"
                      : "1px solid #e5e7eb",
                  background: filterCategory === item ? "#fff0f7" : "#fafafa",
                  color: "#333",
                  borderRadius: 999,
                  padding: "6px 10px",
                  fontSize: 12,
                  cursor: "pointer",
                }}
              >
                {item}
              </button>
            ))}
          </div>

          <div
            style={{
              display: "flex",
              gap: 6,
              flexWrap: "wrap",
              marginBottom: 14,
              alignItems: "center",
            }}
          >
            <button
              onClick={() => {
                setRankingMode("new");
                setCurrentPage(1);
              }}
              style={{
                border:
                  rankingMode === "new"
                    ? "1px solid #0ea5e9"
                    : "1px solid #e5e7eb",
                background: rankingMode === "new" ? "#ecfeff" : "#fafafa",
                color: "#333",
                borderRadius: 999,
                padding: "6px 10px",
                fontSize: 12,
                cursor: "pointer",
              }}
            >
              新着順
            </button>

            <button
              onClick={() => {
                setRankingMode("alltime");
                setCurrentPage(1);
              }}
              style={{
                border:
                  rankingMode === "alltime"
                    ? "1px solid #7c3aed"
                    : "1px solid #e5e7eb",
                background: rankingMode === "alltime" ? "#f5f3ff" : "#fafafa",
                color: "#333",
                borderRadius: 999,
                padding: "6px 10px",
                fontSize: 12,
                cursor: "pointer",
              }}
            >
              人気順
            </button>

            <button
              onClick={() => {
                setRankingMode("weekly");
                setCurrentPage(1);
              }}
              style={{
                border:
                  rankingMode === "weekly"
                    ? "1px solid #7c3aed"
                    : "1px solid #e5e7eb",
                background: rankingMode === "weekly" ? "#f5f3ff" : "#fafafa",
                color: "#333",
                borderRadius: 999,
                padding: "6px 10px",
                fontSize: 12,
                cursor: "pointer",
              }}
            >
              週間人気順
            </button>
          </div>

          <p style={{ color: "#444", fontSize: 13, lineHeight: 1.6 }}>
            コメント数が多いほど上に来るよ。
          </p>

          <div style={{ display: "grid", gap: 10, marginTop: 12 }}>
            {paginatedThreads.length === 0 ? (
              <div
                style={{
                  borderRadius: 16,
                  padding: 14,
                  background: "#fff7fb",
                  border: "1px solid #f3c9df",
                  color: "#555",
                  fontSize: 14,
                }}
              >
                この条件のスレはまだないよ
              </div>
            ) : (
              paginatedThreads.map((thread) => {
                const weeklyCount = getWeeklyCommentCount(thread);
                const allCount = thread.comments.length;
                const voteTotal = getVoteTotals(thread).total;

                return (
                  <button
                    key={thread.id}
                    onClick={() => openThread(thread)}
                    style={{
                      textAlign: "left",
                      border:
                        selectedThreadId === thread.id
                          ? "2px solid #ff7eb6"
                          : "1px solid #e5e7eb",
                      background:
                        selectedThreadId === thread.id ? "#fff0f7" : "#fff",
                      borderRadius: 16,
                      padding: 14,
                      cursor: "pointer",
                      color: "#111",
                    }}
                  >
                    <div
                      style={{
                        display: "inline-block",
                        fontSize: 11,
                        color: "#666",
                        background: "#f6f6f6",
                        borderRadius: 999,
                        padding: "3px 8px",
                        marginBottom: 8,
                      }}
                    >
                      {thread.category}
                    </div>

                    <div
                      style={{
                        fontWeight: "bold",
                        marginBottom: 8,
                        fontSize: 14,
                        color: "#111",
                        lineHeight: 1.5,
                      }}
                    >
                      {thread.title}
                    </div>

                    <div style={{ fontSize: 12, color: "#666", marginBottom: 4 }}>
                      投票数: {voteTotal}
                    </div>
                    <div style={{ fontSize: 12, color: "#666", marginBottom: 4 }}>
                      週間コメント: {weeklyCount}
                    </div>
                    <div style={{ fontSize: 12, color: "#666", marginBottom: 4 }}>
                      累計コメント: {allCount}
                    </div>
                    <div style={{ fontSize: 12, color: "#666" }}>
                      更新: {thread.updatedAtText}
                    </div>
                  </button>
                );
              })
            )}
          </div>

          <div
            style={{
              marginTop: 16,
              display: "flex",
              gap: 6,
              flexWrap: "wrap",
              alignItems: "center",
            }}
          >
            {Array.from({ length: totalPages }, (_, i) => i + 1).map((page) => (
              <button
                key={page}
                onClick={() => setCurrentPage(page)}
                style={{
                  minWidth: 32,
                  height: 32,
                  borderRadius: 999,
                  border:
                    currentPage === page
                      ? "1px solid #ff7eb6"
                      : "1px solid #e5e7eb",
                  background: currentPage === page ? "#fff0f7" : "#fff",
                  color: "#111",
                  cursor: "pointer",
                  fontSize: 12,
                }}
              >
                {page}
              </button>
            ))}

            <span style={{ fontSize: 12, color: "#666", marginLeft: 4 }}>
              一番端
            </span>
          </div>
        </aside>

        <section
          className="right-panel"
          style={{
            background: "#ffffff",
            borderRadius: 24,
            padding: 24,
            boxShadow: "0 10px 30px rgba(0,0,0,0.08)",
            border: "2px solid #f7d6e6",
            minHeight: "80vh",
          }}
        >
          {showFlyingComments &&
            selectedThread &&
            selectedThread.comments.length > 0 &&
            flyingComments.map((comment) => (
              <div
                key={comment.cycleKey}
                className="flying-comment"
                style={{
                  top: comment.top,
                  animationDuration: `${TRAVEL_SECONDS}s`,
                  animationDelay: `${comment.delay}s`,
                }}
              >
                {comment.text}
              </div>
            ))}

          <div style={{ position: "relative", zIndex: 10 }}>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                gap: 12,
                alignItems: "center",
                flexWrap: "wrap",
                marginBottom: 8,
              }}
            >
              <h1 style={{ fontSize: 36, margin: 0, color: "#111" }}>
                天秤ちゃん.com
              </h1>

              <button
                onClick={shareToX}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  border: "none",
                  background: "#111",
                  color: "#fff",
                  borderRadius: 999,
                  padding: "12px 16px",
                  cursor: "pointer",
                  fontSize: 14,
                  fontWeight: "bold",
                }}
              >
                <span style={{ fontSize: 18 }}>𝕏</span>
                共有
              </button>
            </div>

            <p
              style={{
                textAlign: "center",
                color: "#444",
                marginBottom: 24,
                lineHeight: 1.7,
              }}
            >
              迷ったら、天秤ちゃんに相談。
              <br />
              AとBをくらべて、やさしく背中を押すサイト。
            </p>

            <div
              style={{
                background: "#fff7fb",
                border: "1px solid #f3c9df",
                borderRadius: 18,
                padding: 16,
                marginBottom: 20,
                position: "relative",
                zIndex: 10,
              }}
            >
              <label
                style={{
                  display: "block",
                  fontWeight: "bold",
                  marginBottom: 8,
                  color: "#111",
                }}
              >
                カテゴリ
              </label>

              <div
                style={{
                  display: "flex",
                  gap: 8,
                  marginBottom: 16,
                  flexWrap: "wrap",
                  alignItems: "center",
                }}
              >
                {["日常", "恋愛", "哲学", "大喜利"].map((item) => (
                  <button
                    key={item}
                    onClick={() => setCategory(item)}
                    style={{
                      border:
                        category === item
                          ? "1px solid #ff7eb6"
                          : "1px solid #e5e7eb",
                      background: category === item ? "#fff0f7" : "#fff",
                      color: "#333",
                      borderRadius: 999,
                      padding: "8px 12px",
                      fontSize: 13,
                      cursor: "pointer",
                    }}
                  >
                    {item}
                  </button>
                ))}

                <button
                  onClick={() => setShowFlyingComments((prev) => !prev)}
                  style={{
                    marginLeft: "auto",
                    border:
                      showFlyingComments
                        ? "1px solid #0f766e"
                        : "1px solid #e5e7eb",
                    background: showFlyingComments ? "#ecfeff" : "#fafafa",
                    color: "#333",
                    borderRadius: 999,
                    padding: "8px 12px",
                    fontSize: 13,
                    cursor: "pointer",
                  }}
                >
                  コメント表示
                </button>
              </div>

              <label
                style={{
                  display: "block",
                  fontWeight: "bold",
                  marginBottom: 8,
                  color: "#111",
                }}
              >
                Aの選択肢
              </label>
              <input
                value={optionA}
                onChange={(e) => setOptionA(e.target.value)}
                placeholder=""
                style={{
                  width: "100%",
                  padding: 14,
                  borderRadius: 12,
                  border: "1px solid #d1d5db",
                  fontSize: 16,
                  marginBottom: 16,
                  color: "#111",
                  background: "#fff",
                  outline: "none",
                }}
              />

              <label
                style={{
                  display: "block",
                  fontWeight: "bold",
                  marginBottom: 8,
                  color: "#111",
                }}
              >
                Bの選択肢
              </label>
              <input
                value={optionB}
                onChange={(e) => setOptionB(e.target.value)}
                placeholder=""
                style={{
                  width: "100%",
                  padding: 14,
                  borderRadius: 12,
                  border: "1px solid #d1d5db",
                  fontSize: 16,
                  color: "#111",
                  background: "#fff",
                  outline: "none",
                }}
              />

              <button
                onClick={handleConsult}
                disabled={isLoading}
                style={{
                  marginTop: 18,
                  width: "100%",
                  padding: 14,
                  borderRadius: 999,
                  border: "none",
                  background: isLoading ? "#f2a8c8" : "#ff7eb6",
                  color: "white",
                  fontSize: 16,
                  fontWeight: "bold",
                  cursor: isLoading ? "not-allowed" : "pointer",
                }}
              >
                {isLoading ? "天秤ちゃんが考え中..." : "天秤ちゃんに相談する"}
              </button>
            </div>

            <div
              style={{
                background: "#f8fbff",
                border: "1px solid #d7e7ff",
                borderRadius: 18,
                padding: 18,
                marginBottom: 18,
                position: "relative",
                zIndex: 10,
              }}
            >
              <h2 style={{ marginTop: 0, color: "#111" }}>相談結果</h2>

              {!result ? (
                <p style={{ color: "#555", lineHeight: 1.7 }}>
                  まだ結果は出ていないよ。
                  <br />
                  上にAとBを入れて、相談ボタンを押してみてね。
                </p>
              ) : result.contentMode === "blocked" ? (
                <div style={{ lineHeight: 1.9, color: "#111" }}>
                  <p>
                    <strong>カテゴリ:</strong> {category}
                  </p>
                  <p>{result.tenbinComment}</p>
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "flex-end",
                      marginTop: 16,
                    }}
                  >
                    <button
                      onClick={handlePublish}
                      disabled={!hasDraft}
                      style={{
                        border: "none",
                        background: hasDraft ? "#111" : "#d1d5db",
                        color: "#fff",
                        borderRadius: 999,
                        padding: "12px 18px",
                        cursor: hasDraft ? "pointer" : "not-allowed",
                        fontSize: 14,
                        fontWeight: "bold",
                      }}
                    >
                      投稿する
                    </button>
                  </div>
                </div>
              ) : result.contentMode === "risky" ? (
                <div style={{ lineHeight: 1.9, color: "#111" }}>
                  <p>
                    <strong>カテゴリ:</strong> {category}
                  </p>
                  <p>{result.aReason}</p>
                  <p>{result.bReason}</p>
                  <p>{result.socialReason}</p>
                  <p>
                    <strong>天秤ちゃん:</strong> {result.tenbinComment}
                  </p>
                  <p>
                    <strong>結論:</strong> {result.leaning}
                  </p>
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "flex-end",
                      marginTop: 16,
                    }}
                  >
                    <button
                      onClick={handlePublish}
                      disabled={!hasDraft}
                      style={{
                        border: "none",
                        background: hasDraft ? "#111" : "#d1d5db",
                        color: "#fff",
                        borderRadius: 999,
                        padding: "12px 18px",
                        cursor: hasDraft ? "pointer" : "not-allowed",
                        fontSize: 14,
                        fontWeight: "bold",
                      }}
                    >
                      投稿する
                    </button>
                  </div>
                </div>
              ) : (
                <div style={{ lineHeight: 1.9, color: "#111" }}>
                  <p>
                    <strong>カテゴリ:</strong> {category}
                  </p>
                  <p>
                    <strong>Aのいい理由:</strong> {result.aReason}
                  </p>
                  <p>
                    <strong>Bのいい理由:</strong> {result.bReason}
                  </p>
                  <p>
                    <strong>社会的な見方:</strong> {result.socialReason}
                  </p>

                  <div
                    style={{
                      marginTop: 14,
                      marginBottom: 14,
                      padding: 14,
                      borderRadius: 16,
                      background: "#fff8e7",
                      border: "1px solid #f2d39b",
                    }}
                  >
                    <div
                      style={{
                        fontSize: 12,
                        color: "#8a6a00",
                        marginBottom: 6,
                        fontWeight: "bold",
                      }}
                    >
                      偉人の言葉らしいよ
                    </div>
                    <div style={{ fontSize: 15, fontWeight: "bold", color: "#111" }}>
                      {quoteName || "だれかえらい人"}
                    </div>
                    <div style={{ fontSize: 14, color: "#444", marginTop: 4 }}>
                      {quoteBody}
                    </div>
                  </div>

                  <p>
                    <strong>天秤ちゃん:</strong> {result.tenbinComment}
                  </p>
                  <p>
                    <strong>結論:</strong> {result.leaning}
                  </p>

                  <div
                    style={{
                      display: "flex",
                      justifyContent: "flex-end",
                      marginTop: 16,
                    }}
                  >
                    <button
                      onClick={handlePublish}
                      disabled={!hasDraft}
                      style={{
                        border: "none",
                        background: hasDraft ? "#111" : "#d1d5db",
                        color: "#fff",
                        borderRadius: 999,
                        padding: "12px 18px",
                        cursor: hasDraft ? "pointer" : "not-allowed",
                        fontSize: 14,
                        fontWeight: "bold",
                      }}
                    >
                      投稿する
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div
              style={{
                background: "#fff",
                border: "1px solid #e5e7eb",
                borderRadius: 18,
                padding: 18,
                position: "relative",
                zIndex: 10,
              }}
            >
              <h2 style={{ marginTop: 0, color: "#111" }}>コメント</h2>

              {!selectedThread ? (
                <p style={{ color: "#666" }}>先に投稿済みのスレッドを選んでね。</p>
              ) : (
                <>
                  <div
                    style={{
                      marginBottom: 16,
                      padding: 14,
                      borderRadius: 16,
                      background: "#fff7fb",
                      border: "1px solid #f3c9df",
                    }}
                  >
                    <div
                      style={{
                        fontSize: 14,
                        fontWeight: "bold",
                        marginBottom: 10,
                        color: "#111",
                      }}
                    >
                      あなたならどっち？
                    </div>

                    <div style={{ display: "flex", gap: 10, marginBottom: 12 }}>
                      <button
                        onClick={() => handleVote("A")}
                        disabled={isVoteLoading}
                        style={{
                          flex: 1,
                          border: myVote === "A" ? "2px solid #ff7eb6" : "1px solid #ddd",
                          background: myVote === "A" ? "#fff0f7" : "#fff",
                          borderRadius: 14,
                          padding: "12px 10px",
                          cursor: isVoteLoading ? "not-allowed" : "pointer",
                          color: "#111",
                          fontWeight: "bold",
                          opacity: isVoteLoading ? 0.7 : 1,
                        }}
                      >
                        Aにする
                      </button>

                      <button
                        onClick={() => handleVote("B")}
                        disabled={isVoteLoading}
                        style={{
                          flex: 1,
                          border: myVote === "B" ? "2px solid #7c3aed" : "1px solid #ddd",
                          background: myVote === "B" ? "#f5f3ff" : "#fff",
                          borderRadius: 14,
                          padding: "12px 10px",
                          cursor: isVoteLoading ? "not-allowed" : "pointer",
                          color: "#111",
                          fontWeight: "bold",
                          opacity: isVoteLoading ? 0.7 : 1,
                        }}
                      >
                        Bにする
                      </button>
                    </div>

                    {selectedThread.voteComment && (
                      <div
                        style={{
                          marginBottom: 12,
                          padding: 12,
                          borderRadius: 14,
                          background: "#fff0f7",
                          border: "1px solid #f5b4d2",
                          color: "#111",
                          lineHeight: 1.7,
                          fontSize: 14,
                        }}
                      >
                        <strong>天秤ちゃん:</strong> {selectedThread.voteComment}
                      </div>
                    )}

                    <div style={{ fontSize: 13, color: "#555", marginBottom: 8 }}>
                      総投票数: {selectedVoteTotal}
                    </div>

                    <div style={{ display: "grid", gap: 10 }}>
                      <div>
                        <div
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            fontSize: 13,
                            marginBottom: 4,
                            color: "#111",
                          }}
                        >
                          <span>A</span>
                          <span>{selectedVoteA}%</span>
                        </div>
                        <div
                          style={{
                            width: "100%",
                            height: 12,
                            background: "#f3f4f6",
                            borderRadius: 999,
                            overflow: "hidden",
                          }}
                        >
                          <div
                            style={{
                              width: `${selectedVoteA}%`,
                              height: "100%",
                              background: "#ff7eb6",
                            }}
                          />
                        </div>
                      </div>

                      <div>
                        <div
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            fontSize: 13,
                            marginBottom: 4,
                            color: "#111",
                          }}
                        >
                          <span>B</span>
                          <span>{selectedVoteB}%</span>
                        </div>
                        <div
                          style={{
                            width: "100%",
                            height: 12,
                            background: "#f3f4f6",
                            borderRadius: 999,
                            overflow: "hidden",
                          }}
                        >
                          <div
                            style={{
                              width: `${selectedVoteB}%`,
                              height: "100%",
                              background: "#7c3aed",
                            }}
                          />
                        </div>
                      </div>
                    </div>
                  </div>

                  <div
                    style={{
                      fontSize: 13,
                      color: "#666",
                      marginBottom: 12,
                      lineHeight: 1.7,
                    }}
                  >
                    1人2回まで / 15文字まで
                    <br />
                    コメント数で人気順が変わるよ。
                  </div>

                  <div
                    style={{
                      display: "flex",
                      gap: 8,
                      marginBottom: 16,
                      alignItems: "center",
                    }}
                  >
                    <input
                      value={commentText}
                      onChange={(e) => setCommentText(e.target.value)}
                      maxLength={COMMENT_LIMIT}
                      placeholder="15文字まで"
                      style={{
                        flex: 1,
                        padding: 12,
                        borderRadius: 12,
                        border: "1px solid #d1d5db",
                        fontSize: 14,
                        color: "#111",
                        background: "#fff",
                        outline: "none",
                      }}
                    />
                    <button
                      onClick={handleAddComment}
                      style={{
                        border: "none",
                        background: "#111",
                        color: "#fff",
                        borderRadius: 999,
                        padding: "12px 16px",
                        cursor: "pointer",
                        fontSize: 14,
                      }}
                    >
                      書き込む
                    </button>
                  </div>

                  <div style={{ display: "grid", gap: 10 }}>
                    {selectedThread.comments.length === 0 ? (
                      <div
                        style={{
                          borderRadius: 14,
                          padding: 12,
                          background: "#fafafa",
                          color: "#666",
                          border: "1px solid #eee",
                        }}
                      >
                        まだコメントはないよ
                      </div>
                    ) : (
                      selectedThread.comments.map((comment) => (
                        <div
                          key={comment.id}
                          style={{
                            borderRadius: 14,
                            padding: 12,
                            background: "#fafafa",
                            color: "#111",
                            border: "1px solid #eee",
                          }}
                        >
                          <div style={{ fontSize: 14, marginBottom: 4 }}>
                            {comment.text}
                          </div>
                          <div style={{ fontSize: 12, color: "#666" }}>
                            {new Date(comment.createdAt).toLocaleString("ja-JP")}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </>
              )}
            </div>

            {selectedThread && (
              <div
                style={{
                  marginTop: 16,
                  color: "#666",
                  fontSize: 13,
                }}
              >
                今見ているスレ:{" "}
                <strong style={{ color: "#111" }}>{selectedThread.title}</strong>
              </div>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}