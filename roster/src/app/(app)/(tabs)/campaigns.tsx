import { router, type Href } from 'expo-router';
import { Image, StyleSheet, Text, View } from 'react-native';

import { Screen, WorkspaceSwitcher } from '../../../components/chrome';
import {
  Avatar,
  Button,
  Card,
  Pill,
  ProgressBar,
  SectionHeader,
  Title,
} from '../../../components/ui';
import { fmtShort, inr } from '../../../lib/format';
import { photos } from '../../../lib/images';
import {
  campaignSpend,
  collabsForCampaign,
  creatorById,
  isCampaignActive,
} from '../../../store/selectors';
import { useNow, useStore } from '../../../store/store';
import type { Campaign } from '../../../store/types';
import { colors, radius, space, type } from '../../../theme';

function CampaignCard({ campaign, active }: { campaign: Campaign; active: boolean }) {
  const { state } = useStore();
  const spend = campaignSpend(state, campaign);
  const cols = collabsForCampaign(state, campaign.id);
  return (
    <Card
      testID={`campaign-${campaign.id}`}
      onPress={() => router.push(`/campaign/${campaign.id}` as Href)}
      style={{ padding: 0, overflow: 'hidden', marginBottom: space.lg }}
    >
      <Image source={photos[campaign.cover ?? 'cover']} style={s.cover} resizeMode="cover" />
      <View style={{ padding: space.lg }}>
        <View
          style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
        >
          <Text style={[type.h2, { flex: 1 }]}>{campaign.name}</Text>
          <Pill label={active ? 'Active' : 'Completed'} tone={active ? 'green' : 'grey'} />
        </View>
        <Text style={[type.small, { marginTop: 2 }]}>
          {fmtShort(campaign.startDate)} – {fmtShort(campaign.endDate)} · Budget{' '}
          {inr(campaign.budget)}
        </Text>
        <View style={{ marginTop: space.md }}>
          <ProgressBar value={spend.committed} max={spend.budget} />
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 }}>
            <Text style={type.small}>{inr(spend.committed)} committed</Text>
            <Text style={type.small}>
              {spend.published}/{cols.length} published
            </Text>
          </View>
        </View>
        <View style={{ flexDirection: 'row', marginTop: space.md }}>
          {cols.slice(0, 5).map((c, i) => {
            const cr = creatorById(state, c.creatorId);
            return cr ? (
              <View
                key={c.id}
                style={{
                  marginLeft: i ? -10 : 0,
                  borderWidth: 2,
                  borderColor: colors.surface,
                  borderRadius: 20,
                }}
              >
                <Avatar name={cr.name} avatar={cr.avatar} size={36} />
              </View>
            ) : null;
          })}
        </View>
      </View>
    </Card>
  );
}

export default function CampaignsScreen() {
  const { state } = useStore();
  const now = useNow();
  const sorted = [...state.campaigns].sort((a, b) => b.startDate - a.startDate);
  const active = sorted.filter((c) => isCampaignActive(c, now));
  const past = sorted.filter((c) => !isCampaignActive(c, now));
  return (
    <Screen
      footer={
        <Button
          testID="new-campaign"
          label="New campaign"
          icon="add"
          onPress={() => router.push('/campaign/new')}
        />
      }
    >
      <WorkspaceSwitcher />
      <Title>Campaigns</Title>
      {active.map((c) => (
        <CampaignCard key={c.id} campaign={c} active />
      ))}
      {past.length ? <SectionHeader title="Past campaigns" /> : null}
      {past.map((c) => (
        <CampaignCard key={c.id} campaign={c} active={false} />
      ))}
    </Screen>
  );
}

const s = StyleSheet.create({
  cover: {
    width: '100%',
    height: 120,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
  },
});
