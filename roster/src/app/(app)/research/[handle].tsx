// Creator research report: public numbers, the brands they've worked with, their audience and
// growth, and whether they're right for this business, with the Guide's take on it.
import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import { GuideOrb } from '../../../components/brand';
import { BackRow, Screen } from '../../../components/chrome';
import { FactorRow, FitScore, FIT_COLORS, ShareBar } from '../../../components/fit';
import { GuideLink, RichText } from '../../../components/guide';
import {
  Avatar,
  Button,
  Card,
  Chip,
  EmptyState,
  Notice,
  Pill,
  SectionHeader,
  type IconName,
} from '../../../components/ui';
import { compactIndian, firstName, fmtShort, groupIndian } from '../../../lib/format';
import { askClaude, buildPrompt } from '../../../store/guide';
import { AGE_BANDS } from '../../../store/profiles';
import {
  DEAL_TEXT,
  fitSentence,
  postingText,
  researchCreator,
  researchPrompt,
  researchSourceNote,
  researchSteps,
  tryHandles,
  type BrandWork,
  type CreatorReport,
  type ResearchPost,
} from '../../../store/research';
import { agencyOf } from '../../../store/selectors';
import { useNow, useStore } from '../../../store/store';
import { colors, radius, space, type } from '../../../theme';

/** Handles already researched this visit open straight away, without the steps. */
const seen = new Set<string>();
/** The Guide's take on each report this visit, so reopening doesn't ask Claude again. */
const takes = new Map<string, string>();

const KIND_ICON: Record<ResearchPost['kind'], IconName> = {
  reel: 'film-outline',
  photo: 'image-outline',
  carousel: 'albums-outline',
};

const PLATFORM_ICON: Record<string, IconName> = {
  Instagram: 'logo-instagram',
  YouTube: 'logo-youtube',
  Facebook: 'logo-facebook',
  LinkedIn: 'logo-linkedin',
};

export default function ResearchReport() {
  const params = useLocalSearchParams<{ handle: string }>();
  const handle = `@${String(params.handle ?? '')
    .replace(/^@/, '')
    .toLowerCase()}`;
  const { state, actions } = useStore();
  const now = useNow();
  // The report is worked out once per visit to the screen (and again if the business changes).
  const [at] = useState(now);
  const report = useMemo(
    () => researchCreator(state, handle, at),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [handle, at, state.business, state.creators],
  );
  const steps = researchSteps(handle, state.workspace.name);
  const [step, setStep] = useState(seen.has(handle) ? steps.length : 0);
  const digging = step < steps.length;

  useEffect(() => {
    if (!digging) return;
    const t = setTimeout(() => setStep((n) => n + 1), 320);
    return () => clearTimeout(t);
  }, [digging, step]);

  useEffect(() => {
    if (digging) return;
    seen.add(handle);
    if (report)
      actions.noteResearch({
        handle: report.handle,
        name: report.name,
        score: report.fit.score,
        label: report.fit.label,
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [digging, handle]);

  const back = (
    <BackRow
      label="Check an agency"
      icon={<Ionicons name="search-outline" size={18} color={colors.text} />}
    />
  );

  if (digging) {
    return (
      <Screen tab="agencies">
        {back}
        <View style={s.digging} testID="research-digging">
          <GuideOrb size={44} />
          <Text style={[type.h2, { marginTop: space.md, textAlign: 'center' }]}>
            Researching {handle}
          </Text>
          <View style={{ marginTop: space.lg, alignSelf: 'stretch', gap: 10 }}>
            {steps.map((t, i) => (
              <View key={t} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                {i < step ? (
                  <Ionicons name="checkmark-circle" size={20} color={colors.success} />
                ) : i === step ? (
                  <ActivityIndicator size="small" color={colors.primary} />
                ) : (
                  <Ionicons name="ellipse-outline" size={20} color={colors.textFaint} />
                )}
                <Text
                  style={[
                    type.body,
                    { color: i <= step ? colors.text : colors.textFaint, flex: 1 },
                  ]}
                >
                  {t}
                </Text>
              </View>
            ))}
          </View>
        </View>
      </Screen>
    );
  }

  if (!report) {
    return (
      <Screen tab="agencies">
        {back}
        <EmptyState
          icon="search-outline"
          title={`No public profile for ${handle}`}
          body="This demo has sample profiles for a few creators. The live app reads any public Instagram creator or business account."
        />
        <Text style={[type.label, { marginBottom: 8 }]}>Try one of these</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 8 }}>
          {tryHandles(state).map((h) => (
            <Chip
              key={h}
              label={h}
              onPress={() => router.replace(`/research/${h.slice(1)}` as Href)}
            />
          ))}
        </View>
        <GuideLink question={`What do you know about ${handle}?`} testID="research-ask-guide" />
      </Screen>
    );
  }

  return <Report report={report} />;
}

function Report({ report: r }: { report: CreatorReport }) {
  const { state } = useStore();
  const agency = agencyOf(state, r.creator);
  const first = firstName(r.name);
  const f = r.fit;
  const c = FIT_COLORS[f.tone];
  const posts = r.posts;
  const maxGrowth = Math.max(...r.growth.months.map((m) => m.followers));
  const addHref = `/creator/new?${Object.entries({
    name: r.name,
    handle: r.handle,
    city: r.city,
    niche: r.niche,
    followers: String(r.followers),
  })
    .filter(([, v]) => v)
    .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
    .join('&')}`;

  return (
    <Screen
      tab="agencies"
      footer={
        r.creator ? (
          <Button
            testID="research-open-profile"
            label={`Open ${first}’s profile`}
            icon="person-outline"
            onPress={() => router.push(`/creator/${r.creator!.id}` as Href)}
          />
        ) : (
          <Button
            testID="research-add"
            label="Add to an agency’s roster"
            icon="business-outline"
            onPress={() => router.push(addHref as Href)}
          />
        )
      }
    >
      <BackRow
        label="Check an agency"
        icon={<Ionicons name="search-outline" size={18} color={colors.text} />}
      />

      <View style={s.head}>
        <Avatar name={r.name} avatar={r.creator?.avatar} size={72} />
        <View style={{ flex: 1, marginLeft: space.lg }}>
          <Text style={[type.title, { fontSize: 26, marginBottom: 0 }]} testID="research-name">
            {r.name}
          </Text>
          <Text style={[type.body, { color: colors.textMuted }]}>{r.handle}</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 }}>
            <Text style={type.small}>
              {r.niche} · {r.city}
            </Text>
            {r.platforms.map((p) => (
              <Ionicons
                key={p}
                name={PLATFORM_ICON[p] ?? 'globe-outline'}
                size={15}
                color={colors.textMuted}
              />
            ))}
          </View>
        </View>
      </View>
      <Text style={[type.small, { marginBottom: space.sm }]}>{r.bio}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: space.md }}>
        {r.creator ? (
          <Pill
            label={`On ${agency?.name ?? 'an agency'}’s roster`}
            tone="violet"
            icon="business"
          />
        ) : (
          <Pill label="New to you" tone="accent" icon="sparkles" />
        )}
        <Pill label="Sample data" tone="grey" icon="flask-outline" />
      </View>

      {/* The verdict */}
      <View style={[s.verdict, { backgroundColor: c.bg }]} testID="research-fit">
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          <FitScore score={f.score} tone={f.tone} size={78} testID="research-score" />
          <View style={{ flex: 1 }}>
            <Text style={[type.small, { color: c.fg, fontWeight: '700' }]}>
              Fit for {r.brandName}
            </Text>
            <Text style={[type.h2, { color: c.fg }]} testID="research-label">
              {f.label}
            </Text>
            {f.capped ? (
              <Text style={[type.small, { color: c.fg }]}>Held down: {f.capped.toLowerCase()}</Text>
            ) : null}
          </View>
        </View>
        <GuideTake report={r} />
      </View>

      <SectionHeader title="Why" />
      <Card style={{ paddingVertical: 4 }}>
        {f.factors.map((x) => (
          <FactorRow key={x.id} factor={x} />
        ))}
        <Text style={[type.tiny, { paddingVertical: 8 }]}>
          The first three decide fit; the rest can hold it down.
        </Text>
      </Card>

      <SectionHeader title="The numbers" />
      <View style={s.grid}>
        <Tile value={compactIndian(r.followers)} label="followers" />
        <Tile
          value={`${r.stats.engagement.toFixed(1)}%`}
          label={`engagement (${r.stats.typical}% typical)`}
          tone={r.stats.engagement >= r.stats.typical ? 'good' : 'bad'}
        />
        <Tile value={compactIndian(r.stats.avgViews)} label="average reel views" />
        <Tile
          value={`${r.growth.total >= 0 ? '+' : ''}${Math.round(r.growth.total * 100)}%`}
          label="followers in 6 months"
          tone={r.growth.spike ? 'bad' : undefined}
        />
        <Tile value={groupIndian(r.following)} label="following" />
        <Tile value={`${r.stats.ads}/${posts.length}`} label="recent posts are ads" />
      </View>
      <Text style={[type.small, { marginBottom: space.sm }]}>
        Posts {postingText(r.stats.perWeek)}; last post{' '}
        {r.stats.lastPostDays === 0 ? 'today' : `${r.stats.lastPostDays} days ago`}.
        {r.stats.best && r.stats.best.times >= 1.2
          ? ` ${r.stats.best.kind === 'reel' ? 'Reels' : r.stats.best.kind === 'carousel' ? 'Carousels' : 'Photos'} do best: ${r.stats.best.times.toFixed(1)}× their weakest format.`
          : ''}
        {r.stats.adLift != null
          ? ` Ads get ${Math.abs(Math.round(r.stats.adLift * 100))}% ${r.stats.adLift < 0 ? 'less' : 'more'} engagement than their other posts.`
          : ''}
      </Text>

      <SectionHeader title="Brands they’ve worked with" />
      {r.brands.length ? (
        <Card style={{ paddingVertical: 4 }} testID="research-brands">
          {r.brands.map((b, i) => (
            <BrandRow key={b.handle} brand={b} index={i} />
          ))}
        </Card>
      ) : (
        <Text style={type.small}>No brands in their recent posts.</Text>
      )}
      {r.categories.length ? (
        <View style={{ marginTop: space.sm }}>
          <Text style={[type.label, { marginBottom: 6 }]}>What they promote</Text>
          <View
            style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}
            testID="research-categories"
          >
            {r.categories.map((x) => (
              <Pill key={x} label={x} tone="beige" />
            ))}
          </View>
        </View>
      ) : null}

      <SectionHeader title="Who follows them" />
      <Card testID="research-audience">
        <Text style={[type.h2, { color: colors.primaryText }]}>
          {r.audience.local}% in {r.audience.area}
        </Text>
        <Text style={[type.small, { marginBottom: space.md }]}>
          {r.audience.women}% women · {r.audience.india}% in India · {r.audience.inAges}% aged{' '}
          {r.audience.agesText}
        </Text>
        <Text style={[type.label, { marginBottom: 6 }]}>Top cities</Text>
        {r.audience.top.map(([city, v]) => (
          <ShareBar
            key={city}
            label={city}
            value={v}
            max={60}
            highlight={r.business.areas.some((a) => a.toLowerCase() === city.toLowerCase())}
          />
        ))}
        <Text style={[type.label, { marginVertical: 6 }]}>Ages</Text>
        {AGE_BANDS.map((b) => (
          <ShareBar
            key={b}
            label={b.replace('-', '–')}
            value={r.audience.ages[b]}
            max={60}
            highlight={r.business.ages.includes(b)}
          />
        ))}
        <Text style={[type.tiny, { marginTop: 4 }]}>
          Highlighted: your customers’ cities and ages.
        </Text>
      </Card>

      <SectionHeader title="Follower growth" />
      <Card testID="research-growth">
        <View style={s.chart}>
          {r.growth.months.map((m, i) => {
            const isSpike = r.growth.spike?.month === m.label && i > 0;
            return (
              <View key={m.label} style={{ flex: 1, alignItems: 'center' }}>
                <Text style={[type.tiny, { marginBottom: 4 }]}>{compactIndian(m.followers)}</Text>
                <View
                  style={{
                    width: '62%',
                    height: Math.max(6, (m.followers / maxGrowth) * 96),
                    borderRadius: 6,
                    backgroundColor: isSpike ? colors.danger : colors.primary,
                    opacity: isSpike ? 1 : 0.35 + (0.65 * (i + 1)) / r.growth.months.length,
                  }}
                />
                <Text style={[type.tiny, { marginTop: 4 }]}>{m.label}</Text>
              </View>
            );
          })}
        </View>
        {r.growth.spike ? (
          <Notice
            tone="red"
            icon="trending-up"
            title={`+${compactIndian(r.growth.spike.gained)} followers in ${r.growth.spike.month}`}
            body="A jump this size in one month, then slow growth, often means bought followers."
          />
        ) : (
          <Text style={type.small}>Steady growth, with no sudden jumps.</Text>
        )}
      </Card>

      <SectionHeader title="What people comment" />
      <Card>
        <Text style={[type.body, { fontWeight: '700' }]}>
          {Math.round(r.comments.generic * 100)}% say little (emoji or “Nice 🔥”)
        </Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
          {r.comments.sample.map((x) => (
            <View key={x} style={s.comment}>
              <Text style={type.small}>{x}</Text>
            </View>
          ))}
        </View>
      </Card>

      <SectionHeader title="Recent posts" />
      <Card style={{ paddingVertical: 4 }}>
        {posts.slice(0, 8).map((p, i) => (
          <View key={`${p.at}-${i}`} style={s.post} testID={`research-post-${i}`}>
            <Ionicons
              name={KIND_ICON[p.kind]}
              size={18}
              color={colors.textMuted}
              style={{ marginTop: 2 }}
            />
            <View style={{ flex: 1 }}>
              <Text style={type.small} numberOfLines={2}>
                <Text style={{ color: colors.text, fontWeight: '700' }}>{fmtShort(p.at)} · </Text>
                {p.caption}
              </Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 3 }}>
                <Text style={type.tiny}>
                  ♥ {compactIndian(p.likes)} · 💬 {compactIndian(p.comments)}
                  {p.views ? ` · ▶ ${compactIndian(p.views)}` : ''}
                </Text>
                {p.deal && p.deal !== 'mention' ? (
                  <Pill
                    label={p.deal === 'unlabelled' ? 'No #ad' : 'Ad'}
                    tone={p.deal === 'unlabelled' ? 'red' : 'grey'}
                  />
                ) : null}
              </View>
            </View>
          </View>
        ))}
      </Card>

      {f.checks.length && f.label !== 'Not a fit' ? (
        <>
          <SectionHeader title="Before you book" />
          <Card testID="research-checks">
            {f.checks.map((x) => (
              <View key={x} style={{ flexDirection: 'row', gap: 8, marginBottom: 6 }}>
                <Ionicons name="checkbox-outline" size={18} color={colors.primary} />
                <Text style={[type.body, { flex: 1 }]}>{x}</Text>
              </View>
            ))}
          </Card>
        </>
      ) : null}

      <SectionHeader title={f.label === 'Not a fit' ? 'Our advice' : 'Suggested offer'} />
      <Notice
        tone={f.label === 'Not a fit' ? 'red' : 'green'}
        icon={f.label === 'Not a fit' ? 'hand-left-outline' : 'pricetag-outline'}
        title={f.offer}
        body={r.fee.text}
      />

      <GuideLink
        testID="research-ask-guide"
        question={
          f.score >= 60 && !r.creator
            ? `Write a first message to ${first}`
            : `Is ${r.handle} right for us?`
        }
      />
      <Pressable
        testID="research-instagram"
        accessibilityRole="link"
        onPress={() =>
          void Linking.openURL(`https://www.instagram.com/${r.handle.slice(1)}/`).catch(() => {})
        }
        style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 8 }}
      >
        <Ionicons name="logo-instagram" size={18} color={colors.primary} />
        <Text style={{ color: colors.primary, fontWeight: '700' }}>
          Open {r.handle} on Instagram
        </Text>
      </Pressable>
      <Text style={[type.tiny, { marginTop: space.sm }]} testID="research-source">
        {researchSourceNote()}
      </Text>
    </Screen>
  );
}

/** The Guide's verdict in words: Claude where available, else from the numbers. */
function GuideTake({ report }: { report: CreatorReport }) {
  const { state } = useStore();
  const now = useNow();
  const key = `${report.handle}:${report.fit.score}:${JSON.stringify(report.business)}`;
  const [text, setText] = useState(takes.get(key) ?? '');
  const [status, setStatus] = useState<'writing' | 'ai' | 'plain'>(
    takes.has(key) ? 'ai' : 'writing',
  );

  useEffect(() => {
    if (takes.has(key)) return;
    const ctl = new AbortController();
    const prompt = buildPrompt(
      state,
      now,
      [],
      `In three short sentences: is ${report.handle} right for us, what is the biggest risk, and what should we offer?`,
      'brand',
      [],
      {
        memories: state.guide?.memories.slice(0, 12).map((m) => m.text),
        research: researchPrompt(report),
        live: false,
      },
    );
    askClaude(prompt, (t) => setText(t), { signal: ctl.signal }).then((res) => {
      if (ctl.signal.aborted) return;
      if (res?.ok) {
        takes.set(key, res.text);
        setText(res.text);
        setStatus('ai');
      } else setStatus('plain');
    });
    return () => ctl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const shown = status === 'plain' || !text ? fitSentence(report) : text;
  return (
    <View style={s.take} testID="research-take">
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 }}>
        <GuideOrb size={20} />
        <Text style={[type.label, { flex: 1 }]}>Guide’s take</Text>
        {status === 'writing' ? <ActivityIndicator size="small" color={colors.primary} /> : null}
        {status === 'ai' ? <Text style={type.tiny}>AI</Text> : null}
      </View>
      <RichText text={shown} />
    </View>
  );
}

function BrandRow({ brand: b, index }: { brand: BrandWork; index: number }) {
  return (
    <View style={s.brand} testID={`research-brand-${index}`}>
      <View style={{ flex: 1 }}>
        <Text style={type.h3}>{b.name}</Text>
        <Text style={type.small}>
          {b.category}
          {b.city ? ` · ${b.city}` : ''} · {fmtShort(b.last)}
          {b.posts > 1 ? ` · ${b.posts} posts` : ''}
        </Text>
      </View>
      <View style={{ alignItems: 'flex-end', gap: 4 }}>
        <Pill
          label={DEAL_TEXT[b.deal]}
          tone={b.deal === 'unlabelled' ? 'red' : b.deal === 'mention' ? 'grey' : 'beige'}
        />
        {b.you ? <Pill label="You" tone="green" /> : null}
        {b.rival ? <Pill label="Rival" tone="red" icon="warning-outline" /> : null}
        {b.avoid ? <Pill label="You avoid this" tone="red" icon="ban-outline" /> : null}
      </View>
    </View>
  );
}

function Tile({ value, label, tone }: { value: string; label: string; tone?: 'good' | 'bad' }) {
  return (
    <View style={s.tile}>
      <Text
        style={[
          s.tileValue,
          tone === 'good' && { color: colors.success },
          tone === 'bad' && { color: colors.danger },
        ]}
        numberOfLines={1}
        adjustsFontSizeToFit
      >
        {value}
      </Text>
      <Text style={type.tiny} numberOfLines={2}>
        {label}
      </Text>
    </View>
  );
}

const s = StyleSheet.create({
  digging: { alignItems: 'center', paddingVertical: space.xxl, paddingHorizontal: space.md },
  head: { flexDirection: 'row', alignItems: 'center', marginTop: space.md, marginBottom: space.sm },
  verdict: { borderRadius: radius.lg, padding: space.lg, marginBottom: space.sm },
  take: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: 12,
    marginTop: space.md,
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: space.sm },
  tile: {
    flexBasis: '31%',
    flexGrow: 1,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: 10,
    paddingVertical: 10,
  },
  tileValue: { fontSize: 20, fontWeight: '800', color: colors.primary, letterSpacing: -0.4 },
  brand: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  chart: { flexDirection: 'row', alignItems: 'flex-end', height: 140, marginBottom: space.md },
  comment: {
    backgroundColor: colors.surfaceAlt,
    borderRadius: radius.md,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  post: {
    flexDirection: 'row',
    gap: 10,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
});
