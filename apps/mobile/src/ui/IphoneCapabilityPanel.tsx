import React from 'react';
import { IPHONE_CHECKS, type IphoneCapability } from '../motor/iphoneCapability';
import { iphoneOutcomeStatus } from '../status/capability';
import type { Palette } from '../theme/palette';
import { Body, CapabilityStatusRow, Panel, Row, SecondaryText } from './Blocks';

/** Renders each iPhone check independently with its time and evidence. Gates nothing else in the app. */
export function IphoneCapabilityPanel({ result, palette }: { result: IphoneCapability; palette: Palette }) {
  return (
    <Panel palette={palette}>
      <Body palette={palette}>iPhone capability · inspection only</Body>
      {IPHONE_CHECKS.map(({ key, label }) => {
        const check = result[key];
        const status = iphoneOutcomeStatus(check.outcome);
        return (
          <React.Fragment key={key}>
            {status === null ? (
              <Row label={label} value={check.outcome} palette={palette} />
            ) : (
              <CapabilityStatusRow label={label} status={status} link="unsupported" palette={palette} />
            )}
            <SecondaryText palette={palette}>{`${check.at ?? 'not run'} · ${check.evidence}`}</SecondaryText>
          </React.Fragment>
        );
      })}
      <SecondaryText palette={palette}>
        A framework being present does not make a motor connection possible. Motor control stays disabled on iPhone; charts, routes, logging, weather and voice work normally.
      </SecondaryText>
    </Panel>
  );
}
