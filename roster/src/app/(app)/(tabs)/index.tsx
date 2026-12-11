import Ionicons from '@expo/vector-icons/Ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { router, type Href } from 'expo-router';
import { ImageBackground, Pressable, StyleSheet, Text, View } from 'react-native';

import { GradientBar, GuideOrb } from '../../../components/brand';
import { Screen, WorkspaceSwitcher } from '../../../components/chrome';
import {
  Card,
  ChannelIcon,
  EmptyState,
  Pill,
  SectionHeader,
  StatTile,
  Title,
} from '../../../components/ui';
import { firstName, fmtDay, fmtDue, fmtShort } from '../../../lib/format';
import { coverSource } from '../../../lib/images';
import {
  collabsForCampaign,
  conversationById,
  isCampaignActive,
  todayQueue,
  type QueueItem,
} from '../../../store/selectors';
import { loyaltyStats, TYPE_INFO } from '../../../store/loyalty';
import { useNow, useStore } from '../../../store/store';
import { colors, radius, space, type } from '../../../theme';

function greeting(ts: number) {
  const h = new Date(ts).getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

function QueueIcon({ item }: { item: QueueItem }) {
  const { state } = useStore();
  if (item.kind === 'message') {
    const conv = conversationById(state, item.href.split('/').pop());
    return <ChannelIcon channel={conv?.channel ?? 'whatsapp'} size={22} />;
  }
  const name =
    item.kind === 'review'
      ? 'play-circle-outline'
      : item.kind === 'followup'
        ? 'alarm-outline'
        : 'link-outline';
  return (
    <Ionicons
      name={name}
      size={23}
      color={item.kind === 'followup' && item.overdue ? colors.danger : colors.text}
    />
  );
}

function LoyaltyCard() {
  const { state } = useStore();
  const { program } = state.loyalty;
  const stats = loyaltyStats(state.loyalty);
  const live = program.status === 'live';
  return (
    <Pressable
      testID="loyalty-card"
      onPress={() => router.push('/loyalty' as Href)}
      style={({ pressed }) => [s.loyalty, pressed && { opacity: 0.9 }]}
    >
      <View style={s.loyaltyIcon}>
        <Ionicons name="gift" size={22} color={colors.white} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[type.h3, { fontWeight: '800' }]}>Customer loyalty</Text>
        <Text style={type.small} numberOfLines={1}>
          {live ? TYPE_INFO[program.type].title : 'Paused'} · {stats.members} members ·{' '}
          {stats.ready} can redeem
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={20} color={colors.text} />
    </Pressable>
  );
}

const TODAY_QUESTIONS = ['Brief me on today', 'Which agency is best for us?'];

function GuideCard() {
  return (
    <View testID="today-guide" style={s.guide}>
      <Pressable
        accessibilityRole="button"
        onPress={() => router.push('/guide' as Href)}
        style={({ pressed }) => [s.guideHead, pressed && { opacity: 0.8 }]}
      >
        <GuideOrb size={40} />
        <View style={{ flex: 1 }}>
          <Text style={[type.h3, { fontWeight: '800' }]}>Ask Collavue Guide</Text>
          <Text style={type.small} numberOfLines={2}>
            Briefs on your day, reply drafts, agency checks and India’s ad rules
          </Text>
        </View>
        <Ionicons name="chevron-forward" size={20} color={colors.text} />
      </Pressable>
      <View style={s.guideQs}>
        {TODAY_QUESTIONS.map((q, i) => (
          <Pressable
            key={q}
            testID={`today-guide-q${i}`}
            accessibilityRole="button"
            onPress={() => router.push({ pathname: '/guide', params: { q } } as unknown as Href)}
            style={({ pressed }) => [s.guideQ, pressed && { opacity: 0.75 }]}
          >
            <Text style={s.guideQText} numberOfLines={1}>
              {q}
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

export default function TodayScreen() {
  const { state } = useStore();
  const now = useNow();
  const { queue, upcoming } = todayQueue(state, now);
  const active = [...state.campaigns]
    .filter((c) => isCampaignActive(c, now))
    .sort((a, b) => b.startDate - a.startDate)[0];
  const activeCollabs = active ? collabsForCampaign(state, active.id) : [];
  const agencyCount = new Set(
    activeCollabs.map((c) => state.creators.find((x) => x.id === c.creatorId)?.agencyId),
  ).size;
  const draftsToReview = queue.filter((q) => q.kind === 'review').length;

  return (
    <Screen>
      <WorkspaceSwitcher />
      <Title style={{ marginBottom: 2 }}>
        {greeting(now)}
        {state.session ? `, ${firstName(state.session.name)}` : ''}
      </Title>
      <GradientBar width={100} style={{ marginBottom: 6 }} />
      <Text style={[type.small, { marginBottom: space.md }]}>{fmtDay(now)}</Text>

      {active ? (
        <Pressable
          testID="active-campaign"
          onPress={() => router.push(`/campaign/${active.id}` as Href)}
        >
          <ImageBackground
            source={coverSource(active)}
            style={s.hero}
            imageStyle={{ borderRadius: radius.lg }}
            resizeMode="cover"
          >
            <LinearGradient
              colors={['rgba(11,20,69,0.82)', 'rgba(11,20,69,0.12)']}
              start={{ x: 0, y: 0.5 }}
              end={{ x: 1, y: 0.5 }}
              style={s.heroShade}
            >
              <Text style={s.heroKicker}>Active campaign</Text>
              <Text style={s.heroTitle}>{active.name}</Text>
              <GradientBar width={100} style={{ marginTop: 6, marginBottom: 6 }} />
              <Text style={s.heroMeta}>
                {fmtShort(active.startDate)} – {fmtShort(active.endDate)} · {activeCollabs.length}{' '}
                creators through {agencyCount} {agencyCount === 1 ? 'agency' : 'agencies'}
              </Text>
            </LinearGradient>
          </ImageBackground>
        </Pressable>
      ) : null}

      <LoyaltyCard />
      <GuideCard />

      <SectionHeader
        title="Your work queue"
        action={queue.length ? <Pill label={`${queue.length}`} tone="accent" /> : undefined}
      />
      {queue.length === 0 ? (
        <Card>
          <EmptyState
            icon="checkmark-done-outline"
            title="All caught up"
            body="New messages, drafts and follow-ups will appear here."
          />
        </Card>
      ) : (
        queue.map((item) => (
          <Pressable
            key={item.key}
            testID={`queue-${item.kind}`}
            onPress={() => router.push(item.href as Href)}
            style={({ pressed }) => [s.queueRow, pressed && { backgroundColor: colors.surfaceAlt }]}
          >
            <View style={s.queueIcon}>
              <QueueIcon item={item} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[type.body, { fontWeight: '700' }]} numberOfLines={1}>
                {item.title}
              </Text>
              <Text style={type.small} numberOfLines={1}>
                {item.kind === 'followup'
                  ? `${item.overdue ? 'Overdue · ' : 'Due '}${fmtDue(item.at, now)} · ${item.subtitle}`
                  : item.subtitle}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={20} color={colors.text} />
          </Pressable>
        ))
      )}

      <View style={{ flexDirection: 'row', gap: space.md, marginTop: space.lg }}>
        <StatTile
          value={`${agencyCount}`}
          label={agencyCount === 1 ? 'agency booked' : 'agencies booked'}
          onPress={active ? () => router.push(`/campaign/${active.id}` as Href) : undefined}
        />
        <StatTile
          value={`${draftsToReview}`}
          label={draftsToReview === 1 ? 'draft to review' : 'drafts to review'}
        />
      </View>

      {upcoming.length ? (
        <>
          <SectionHeader title="Coming up" />
          {upcoming.map((t) => {
            const conv = conversationById(state, t.conversationId);
            return (
              <Pressable
                key={t.id}
                testID="upcoming-followup"
                onPress={() => router.push(t.href as Href)}
                style={({ pressed }) => [
                  s.queueRow,
                  pressed && { backgroundColor: colors.surfaceAlt },
                ]}
              >
                <View style={s.queueIcon}>
                  <Ionicons name="calendar-outline" size={22} color={colors.accent} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[type.body, { fontWeight: '700' }]} numberOfLines={1}>
                    {t.title}
                  </Text>
                  <Text style={type.small} numberOfLines={1}>
                    {fmtDue(t.dueAt ?? now, now)} ·{' '}
                    {conv?.channel === 'email' ? 'Email' : 'WhatsApp'} · {conv?.contact.name}
                  </Text>
                </View>
                {t.private ? (
                  <Ionicons
                    name="lock-closed-outline"
                    size={16}
                    color={colors.textMuted}
                    style={{ marginRight: 6 }}
                  />
                ) : null}
                <Ionicons name="chevron-forward" size={20} color={colors.text} />
              </Pressable>
            );
          })}
        </>
      ) : null}
    </Screen>
  );
}

const s = StyleSheet.create({
  guide: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginTop: space.sm,
  },
  guideHead: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  guideQs: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 },
  guideQ: {
    maxWidth: '100%',
    backgroundColor: colors.primarySoft,
    borderRadius: radius.pill,
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  guideQText: { color: colors.primaryText, fontSize: 13.5, fontWeight: '700' },
  loyalty: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.accentSoft,
    borderRadius: radius.md,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginTop: space.sm,
  },
  loyaltyIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hero: { height: 176, borderRadius: radius.lg, overflow: 'hidden', marginBottom: space.sm },
  heroShade: { flex: 1, padding: space.xl, justifyContent: 'flex-end', borderRadius: radius.lg },
  heroKicker: {
    color: 'rgba(255,255,255,0.85)',
    fontSize: 13,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
  heroTitle: {
    color: colors.white,
    fontSize: 30,
    fontWeight: '800',
    letterSpacing: -0.6,
    maxWidth: 230,
  },
  heroMeta: { color: 'rgba(255,255,255,0.9)', fontSize: 14, marginTop: 2 },
  queueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 8,
  },
  queueIcon: { width: 30, alignItems: 'center' },
});
