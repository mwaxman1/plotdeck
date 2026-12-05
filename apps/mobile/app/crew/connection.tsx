import { Stack } from 'expo-router';
import React, { useState } from 'react';
import { isAcceptedServer, isUuid, SERVER_HINT } from '../../src/crew/model';
import { useApp } from '../../src/state/AppState';
import { useCrewSession } from '../../src/state/CrewSession';
import { PALETTES } from '../../src/theme/palette';
import { AppButton, Field, Heading, Notice, Panel, Screen, Section, SecondaryText } from '../../src/ui/Blocks';
import { BackRow } from '../../src/ui/BackRow';

/**
 * Screen 29 (decision D4): the developer connection fields, one tap below the Crew tab so
 * the tab can lead with who sees what. Identity is asked for only here, never before the
 * chart. When a production identity exists (D12) these raw identifiers leave this screen.
 */
export default function CrewConnectionScreen() {
  const { settings } = useApp();
  const palette = PALETTES[settings.palette];
  const crew = useCrewSession();
  const [invite, setInvite] = useState('');
  const [person, setPerson] = useState('');
  const { url, token, crewId } = crew.config;
  const serverError = url !== '' && !isAcceptedServer(url) ? SERVER_HINT : null;
  const label = (idle: string) => (crew.busy === idle ? 'Loading…' : idle);
  const reason = crew.configured ? null : 'Enter an HTTPS or loopback server and dev token.';
  return (
    <>
      <Stack.Screen options={{ title: 'Crew connection' }} />
      <Screen>
        <BackRow to="Crew" palette={palette} />
        <Notice text="Development identity fixture only. Not a production security pass." palette={palette} />
        <Heading palette={palette}>Crew connection</Heading>
        <Panel palette={palette}>
          <Field label="Server address" value={url} onChangeText={(v) => crew.setConfig({ ...crew.config, url: v.trim() })} hint={SERVER_HINT} error={serverError} palette={palette} />
          <Field label="Development token" value={token} onChangeText={(v) => crew.setConfig({ ...crew.config, token: v })} secureTextEntry palette={palette} />
          <Field label="Crew owner ID" value={crewId} onChangeText={(v) => crew.setConfig({ ...crew.config, crewId: v.trim() })} palette={palette} />
          <AppButton
            label={label('Load my crew consent and inbox')}
            disabled={!crew.configured || !isUuid(crewId) || crew.busy !== null}
            onPress={() => void crew.run('Load my crew consent and inbox', () => crew.load(), 'Loaded from the dev server.')}
            palette={palette}
          />
          {reason === null ? null : <SecondaryText palette={palette}>{reason}</SecondaryText>}
        </Panel>
        <Section palette={palette}>Invitation</Section>
        <Field label="Invitation ID" value={invite} onChangeText={setInvite} palette={palette} />
        <AppButton
          label={label('Join invitation')}
          disabled={!crew.configured || !isUuid(invite) || crew.busy !== null}
          onPress={() =>
            void crew.run('Join invitation', async () => {
              const result = (await crew.request('POST', `/v1/crew/invites/${invite}/join`)) as { crew_id: string };
              crew.setConfig({ ...crew.config, crewId: result.crew_id });
              await crew.load(result.crew_id);
            })
          }
          palette={palette}
        />
        <SecondaryText palette={palette}>Joining never publishes anything.</SecondaryText>
        <Field label="Person ID to invite or grant" value={person} onChangeText={setPerson} palette={palette} />
        <AppButton
          label={label('Create one-hour invitation')}
          disabled={!crew.configured || !isUuid(person) || crew.busy !== null}
          onPress={() =>
            void crew.run('Create one-hour invitation', async () => {
              const result = (await crew.request('POST', '/v1/crew/invites', { invitee_id: person, expires_in_seconds: 3600 })) as { id: string };
              setInvite(result.id);
            })
          }
          palette={palette}
        />
        <Section palette={palette}>Publisher grant</Section>
        <SecondaryText palette={palette}>Only the crew owner can grant or remove a member’s publisher role.</SecondaryText>
        <AppButton
          label={label('Grant publisher')}
          disabled={!crew.active || !isUuid(person) || crew.busy !== null}
          onPress={() => void crew.run('Grant publisher', async () => { await crew.request('PUT', `/v1/crew/${crewId}/publishers/${person}`, { enabled: true }); await crew.load(); })}
          palette={palette}
        />
        <AppButton
          label={label('Remove publisher grant')}
          disabled={!crew.active || !isUuid(person) || crew.busy !== null}
          onPress={() => void crew.run('Remove publisher grant', async () => { await crew.request('PUT', `/v1/crew/${crewId}/publishers/${person}`, { enabled: false }); await crew.load(); })}
          palette={palette}
        />
        {crew.message === '' ? null : <SecondaryText palette={palette}>{crew.message}</SecondaryText>}
      </Screen>
    </>
  );
}
