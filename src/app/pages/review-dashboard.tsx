import { useEffect, useState } from "react";
import { useNavigate, Link } from "react-router";
import { LogOut, ArrowLeft, Users, Crown, ChevronRight, Check, Layers, GraduationCap } from "lucide-react";
import { useReviewUser, reviewApiFetch } from "../../utils/review-auth";
import { MemberCard } from "../components/review/member-card";
import { ReviewProgress } from "../components/review/review-progress";

interface SessionMember {
  discord_id: string;
  display_name: string;
  is_leader: boolean;
}

interface ReviewSession {
  id: string;
  title: string;
  team: string;
  team_name: string;
  active: boolean;
  members: SessionMember[];
}

interface MyReview {
  target_id: string;
}

interface SessionProgress {
  done: number;
  total: number;
}

const eduRounds = ["2", "1"] as const;

export function ReviewDashboard() {
  const navigate = useNavigate();
  const { user, loading: authLoading, logout } = useReviewUser();
  const [mySessions, setMySessions] = useState<ReviewSession[]>([]);
  const [session, setSession] = useState<ReviewSession | null>(null);
  const [myReviews, setMyReviews] = useState<MyReview[]>([]);
  const [myLeaderReviews, setMyLeaderReviews] = useState<MyReview[]>([]);
  const [sessionProgress, setSessionProgress] = useState<Record<string, SessionProgress>>({});
  const [eduDone, setEduDone] = useState<Record<string, boolean | null>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!authLoading && !user) {
      navigate("/review/login");
    }
  }, [user, authLoading, navigate]);

  useEffect(() => {
    if (!user) return;
    const controller = new AbortController();
    Promise.all(eduRounds.map(async (round) => {
      try {
        const res = await reviewApiFetch(`/edu-eval/me?round=${round}`, { signal: controller.signal });
        if (res.ok) {
          const data = await res.json();
          if (data.round === round || (round === "1" && data.round === undefined)) {
            return [round, Boolean(data.response)] as const;
          }
        }
      } catch {
        // Other rounds and peer reviews can still be opened independently.
      }
      return [round, null] as const;
    })).then((entries) => {
      if (!controller.signal.aborted) setEduDone(Object.fromEntries(entries));
    });
    return () => controller.abort();
  }, [user]);

  // Fetch sessions list
  useEffect(() => {
    if (!user) return;

    async function fetchSessions() {
      try {
        const sessionsRes = await reviewApiFetch("/review/sessions?active=true");
        if (!sessionsRes.ok) throw new Error("Failed to fetch sessions");
        const { sessions } = await sessionsRes.json();

        const mine = sessions.filter((s: ReviewSession) =>
          s.members?.some((m) => m.discord_id === user!.discord_id)
        );
        setMySessions(mine);

        // Fetch progress for each of my sessions in parallel
        const progressEntries = await Promise.all(
          mine.map(async (sess: ReviewSession) => {
            try {
              const res = await reviewApiFetch(`/review/sessions/${sess.id}/my-reviews`);
              if (!res.ok) return null;
              const { reviews, leader_reviews } = await res.json();
              const reviewedSet = new Set<string>((reviews || []).map((r: any) => r.target_id));
              const leaderReviewedSet = new Set<string>((leader_reviews || []).map((r: any) => r.target_id));
              const others = sess.members.filter((m) => m.discord_id !== user!.discord_id);
              const doneCount = others.filter((m) => {
                const commonDone = reviewedSet.has(m.discord_id);
                const leaderDone = !m.is_leader || leaderReviewedSet.has(m.discord_id);
                return commonDone && leaderDone;
              }).length;
              return [sess.id, { done: doneCount, total: others.length }] as [string, SessionProgress];
            } catch {
              return null;
            }
          })
        );
        const progressMap = Object.fromEntries(
          progressEntries.filter(Boolean) as [string, SessionProgress][]
        );
        setSessionProgress(progressMap);

        // Always show the list: peer review sessions (부서/프로젝트) + 교육평가
        setLoading(false);
      } catch (err) {
        console.error(err);
        setError("데이터를 불러오는데 실패했습니다.");
        setLoading(false);
      }
    }

    fetchSessions();
  }, [user]);

  async function selectSession(sess: ReviewSession) {
    setSession(sess);
    setLoading(true);
    try {
      const reviewsRes = await reviewApiFetch(`/review/sessions/${sess.id}/my-reviews`);
      if (reviewsRes.ok) {
        const data = await reviewsRes.json();
        setMyReviews(data.reviews || []);
        setMyLeaderReviews(data.leader_reviews || []);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }

  if (authLoading || loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-background via-muted/20 to-background">
        <div className="animate-pulse text-foreground/60">로딩 중...</div>
      </div>
    );
  }

  if (!user) return null;

  const handleLogout = async () => {
    await logout();
    navigate("/review/login");
  };

  const otherMembers = session?.members.filter((m) => m.discord_id !== user.discord_id) || [];
  const leaders = session?.members.filter((m) => m.is_leader && m.discord_id !== user.discord_id) || [];

  const reviewedIds = new Set(myReviews.map((r) => r.target_id));
  const leaderReviewedIds = new Set(myLeaderReviews.map((r) => r.target_id));

  return (
    <div className="min-h-screen bg-gradient-to-br from-background via-muted/20 to-background">
      {/* Header */}
      <div className="border-b border-border bg-card/50 backdrop-blur-sm sticky top-0 z-10">
        <div className="max-w-4xl mx-auto px-6 lg:px-8 py-4 flex items-center justify-between">
          <Link
            to="/members"
            className="inline-flex items-center gap-2 text-sm text-foreground/60 hover:text-foreground transition-colors"
          >
            <ArrowLeft className="h-4 w-4" />
            Members
          </Link>
          <div className="flex items-center gap-3">
            <div className="text-right">
              <p className="text-sm font-medium">{user.display_name}</p>
              <p className="text-xs text-foreground/60">{user.team_name}</p>
            </div>
            <button
              onClick={handleLogout}
              className="p-2 text-foreground/60 hover:text-foreground transition-colors"
              title="로그아웃"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      <div className="max-w-4xl mx-auto px-6 lg:px-8 py-8 space-y-8">
        {error && (
          <div className="p-3 bg-destructive/10 border border-destructive/20 rounded-lg">
            <p className="text-sm text-destructive">{error}</p>
          </div>
        )}

        {/* Session list view */}
        {!session && (
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-sm text-foreground/70">
              <Layers className="w-4 h-4 text-primary" />
              <span className="font-medium">
                리뷰 목록
              </span>
            </div>
            <p className="text-xs text-foreground/60">
              피어리뷰와 교육평가를 모두 완료해주세요.
            </p>
            {mySessions.map((sess) => {
              const prog = sessionProgress[sess.id];
              const allDone = !!prog && prog.done >= prog.total;
              return (
                <button
                  key={sess.id}
                  onClick={() => selectSession(sess)}
                  className={`w-full flex items-center justify-between p-4 bg-card border rounded-xl hover:bg-accent/50 transition-all text-left ${
                    allDone ? "border-green-500/40 bg-green-50/40" : "border-border hover:border-primary/40"
                  }`}
                >
                  <div className="flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="font-medium">{sess.title}</p>
                      {allDone && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 bg-green-100 text-green-700 rounded-full">
                          <Check className="w-3 h-3" /> 완료
                        </span>
                      )}
                    </div>
                    <p className="text-sm text-foreground/60 mt-0.5">
                      {sess.team_name} — {sess.members?.length || 0}명
                    </p>
                    {prog && (
                      <div className="mt-2 text-xs">
                        <span className={allDone ? "text-green-600 font-medium" : "text-foreground/60"}>
                          진행률 {prog.done}/{prog.total}
                        </span>
                      </div>
                    )}
                  </div>
                  <ChevronRight className="w-5 h-5 text-foreground/60 flex-shrink-0" />
                </button>
              );
            })}

            {eduRounds.map((round) => (
              <Link
                key={round}
                to={`/review/edu?round=${round}`}
                className={`w-full flex items-center justify-between p-4 bg-card border rounded-xl hover:bg-accent/50 transition-all text-left ${
                  eduDone[round] ? "border-green-500/40 bg-green-50/40" : "border-border hover:border-primary/40"
                }`}
              >
                <div className="flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <GraduationCap className="w-4 h-4 text-primary" />
                    <p className="font-medium">KHUX 4기 교육 만족도 조사 {round}차</p>
                    {eduDone[round] && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 bg-green-100 text-green-700 rounded-full">
                        <Check className="w-3 h-3" /> 완료
                      </span>
                    )}
                  </div>
                  <p className="text-sm text-foreground/60 mt-0.5">
                    5문항{eduDone[round] === false && " · 미제출"}{eduDone[round] === null && " · 제출 상태를 확인할 수 없습니다"}
                  </p>
                </div>
                <ChevronRight className="w-5 h-5 text-foreground/60 flex-shrink-0" />
              </Link>
            ))}
          </div>
        )}

        {!session && mySessions.length === 0 && (
          <div className="text-center py-16">
            <p className="text-foreground/60">현재 진행 중인 피어리뷰가 없습니다.</p>
          </div>
        )}

        {session && (
          <>
            {/* Concurrent sessions banner */}
            {mySessions.length > 1 && (
              <div className="bg-primary/5 border border-primary/20 rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between gap-3 flex-wrap">
                  <div className="flex items-center gap-2 text-sm">
                    <Layers className="w-4 h-4 text-primary" />
                    <span className="font-medium">동시 진행 중 {mySessions.length}개</span>
                  </div>
                  <button
                    onClick={() => { setSession(null); setMyReviews([]); setMyLeaderReviews([]); }}
                    className="text-xs px-3 py-1.5 bg-primary text-primary-foreground rounded-lg font-medium hover:bg-primary/90 transition-colors"
                  >
                    세션 목록 보기
                  </button>
                </div>
                <div className="flex gap-2 flex-wrap">
                  {mySessions.map((s) => {
                    const prog = sessionProgress[s.id];
                    const allDone = !!prog && prog.done >= prog.total;
                    const isCurrent = s.id === session.id;
                    return (
                      <button
                        key={s.id}
                        onClick={() => {
                          if (!isCurrent) selectSession(s);
                        }}
                        disabled={isCurrent}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-full border transition-colors ${
                          isCurrent
                            ? "bg-primary text-primary-foreground border-primary cursor-default"
                            : allDone
                              ? "border-green-500/40 bg-green-50 text-green-700 hover:bg-green-100"
                              : "border-border hover:bg-accent"
                        }`}
                      >
                        {allDone && <Check className="w-3 h-3" />}
                        <span className="font-medium">{s.team_name}</span>
                        {prog && (
                          <span className="opacity-70">
                            {prog.done}/{prog.total}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Session Title */}
            <div className="bg-card border border-border rounded-xl p-6 lg:p-8">
              <div className="flex items-center justify-between">
                <div>
                  <h1 className="text-2xl font-bold">{session.title}</h1>
                  <p className="text-foreground/60 mt-1">{session.team_name} 팀</p>
                </div>
                <button
                  onClick={() => { setSession(null); setMyReviews([]); setMyLeaderReviews([]); }}
                  className="text-xs text-foreground/60 hover:text-foreground transition-colors"
                >
                  다른 리뷰 선택
                </button>
              </div>

              <div className="mt-4 space-y-3">
                <ReviewProgress
                  label="피어리뷰 진행률"
                  done={otherMembers.filter((m) => {
                    const commonDone = reviewedIds.has(m.discord_id);
                    const leaderDone = !m.is_leader || leaderReviewedIds.has(m.discord_id);
                    return commonDone && leaderDone;
                  }).length}
                  total={otherMembers.length}
                />
              </div>
            </div>

            {/* Members */}
            <div>
              <div className="flex items-center gap-2 mb-3">
                <Users className="w-4 h-4 text-primary" />
                <h2 className="font-semibold">팀원 피어리뷰</h2>
                {leaders.length > 0 && (
                  <span className="inline-flex items-center gap-1 text-[11px] text-amber-700">
                    <Crown className="w-3 h-3 text-amber-500" />
                    리더는 추가 평가 항목 포함
                  </span>
                )}
              </div>
              <div className="space-y-2">
                {otherMembers.map((member) => {
                  const commonDone = reviewedIds.has(member.discord_id);
                  const leaderDone = !member.is_leader || leaderReviewedIds.has(member.discord_id);
                  return (
                    <MemberCard
                      key={member.discord_id}
                      name={member.display_name}
                      isLeader={member.is_leader}
                      completed={commonDone && leaderDone}
                      onClick={() => navigate(`/review/${session.id}/${member.discord_id}`)}
                    />
                  );
                })}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
