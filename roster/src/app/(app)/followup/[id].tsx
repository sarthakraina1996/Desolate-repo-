// Set follow-up: an internal PR task that appears in Today on its due date and reopens this conversation.
import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';

import { BackRow, Screen } from '../../../components/chrome';
import {
  Avatar,
  Button,
  Chip,
  EmptyState,
  Field,
  Notice,
  Pill,
  SelectField,
  Title,
  ToggleRow,
} from '../../../components/ui';
import { DAY_MS, firstName, fmtDay, fmtDayLabel, fmtDue, startOfDay } from '../../../lib/format';
import { AgencyMark } from '../../../components/agency';
import { agencyForConversation, conversationById, creatorById } from '../../../store/selectors';
import { useNow, useStore } from '../../../store/store';
import { colors, space, type } from '../../../theme';

const TIMES = [9, 10, 11, 12, 14, 15, 16, 17, 18].map((h) => ({
  value: `${h}`,
  label: `${h % 12 === 0 ? 12 : h % 12}:00 ${h < 12 ? 'AM' : 'PM'}`,
}));

/** The coming Friday (or the one after, if today is Friday). */
function nextFriday(now: number) {
  const d = new Date(startOfDay(now));
  const add = (5 - d.getDay() + 7) % 7 || 7;
  return d.getTime() + add * DAY_MS;
}

export default function FollowUpScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { state, actions, showToast } = useStore();
  const now = useNow();
  const conv = conversationById(state, id);
  const creator = creatorById(state, conv?.creatorId);
  const agency = agencyForConversation(state, conv);
  const name = agency?.name ?? creator?.name ?? conv?.contact.name ?? '';
  // Follow-ups go to the agency contact, about the creator on their roster.
  const who = firstName(conv?.contact.name ?? creator?.name ?? '');
  const [title, setTitle] = useState(
    `Follow up with ${who}${creator && conv && conv.contact.name !== creator.name ? ` about ${firstName(creator.name)}` : ''}`,
  );
  const [isPrivate, setIsPrivate] = useState(true);
  const [day, setDay] = useState(`${nextFriday(now)}`);
  const [hour, setHour] = useState('10');

  const days = useMemo(() => {
    const today = startOfDay(now);
    return Array.from({ length: 14 }, (_, i) => {
      const ts = today + i * DAY_MS;
      const rel = fmtDayLabel(ts, now);
      return {
        value: `${ts}`,
        label: rel === 'Today' || rel === 'Tomorrow' ? `${rel} · ${fmtDay(ts)}` : fmtDay(ts),
      };
    });
  }, [now]);

  if (!conv) {
    return (
      <Screen tab="inbox">
        <BackRow />
        <EmptyState icon="calendar-outline" title="Conversation not found" />
      </Screen>
    );
  }

  const dueAt = Number(day) + Number(hour) * 60 * 60 * 1000;
  const suggestions = [
    'Send tasting brief',
    'Check draft status',
    'Confirm posting date',
    'Ask for live link',
  ];

  function save() {
    if (!conv || !title.trim()) return;
    if (dueAt < now) {
      setDay(`${startOfDay(now) + DAY_MS}`);
      return;
    }
    actions.addFollowUp(conv.id, title.trim(), dueAt, isPrivate);
    showToast({
      icon: 'check',
      title: 'Follow-up added to Today',
      body: `${title.trim()} · ${fmtDue(dueAt, now)}`,
    });
    router.back();
  }

  return (
    <Screen
      tab="inbox"
      footer={
        <Button
          testID="add-to-today"
          label="Add to Today"
          onPress={save}
          disabled={!title.trim()}
        />
      }
    >
      <BackRow
        label="Inbox"
        icon={<Ionicons name="mail-outline" size={18} color={colors.text} />}
      />
      <Title>Set follow-up</Title>
      <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: space.md }}>
        {agency ? (
          <AgencyMark agency={agency} size={64} />
        ) : (
          <Avatar name={name} avatar={creator?.avatar} size={64} />
        )}
        <View style={{ marginLeft: 14, flex: 1 }}>
          <Text style={[type.h2, { fontSize: 20 }]} numberOfLines={1}>
            {name}
          </Text>
          {agency ? (
            <Text style={[type.small, { color: colors.textMuted }]} numberOfLines={1}>
              {conv.contact.name}
              {creator ? ` · about ${firstName(creator.name)}` : ''}
            </Text>
          ) : null}
          <View style={{ marginTop: 4 }}>
            <Pill
              label={conv.channel === 'email' ? 'Email' : 'WhatsApp'}
              icon={conv.channel === 'email' ? 'mail-outline' : 'logo-whatsapp'}
              tone="beige"
            />
          </View>
        </View>
      </View>
      <Notice
        icon="calendar-outline"
        title="Schedule an internal PR task for your team."
        body="It appears in Today on its due date and opens this conversation."
      />
      <ToggleRow
        testID="private-toggle"
        label="Private task"
        description={isPrivate ? 'Only you see it' : 'Visible to your whole team'}
        icon="lock-closed-outline"
        value={isPrivate}
        onChange={setIsPrivate}
      />
      <Field testID="task-title" label="Task" value={title} onChangeText={setTitle} />
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ marginTop: -4, marginBottom: space.md }}
      >
        {suggestions.map((sug) => (
          <Chip
            key={sug}
            label={sug}
            active={title === sug}
            tone="green"
            onPress={() => setTitle(sug)}
          />
        ))}
      </ScrollView>
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <View style={{ flex: 1.2 }}>
          <SelectField
            testID="due-date"
            label="Due date"
            value={day}
            options={days}
            onChange={setDay}
            icon={<Ionicons name="calendar-outline" size={18} color={colors.text} />}
          />
        </View>
        <View style={{ flex: 1 }}>
          <SelectField
            label="Time"
            value={hour}
            options={TIMES}
            onChange={setHour}
            icon={<Ionicons name="time-outline" size={18} color={colors.text} />}
          />
        </View>
      </View>
      {dueAt < now ? (
        <Text style={[type.small, { color: colors.danger }]}>
          That time has passed. Pick a later time.
        </Text>
      ) : null}
    </Screen>
  );
}
