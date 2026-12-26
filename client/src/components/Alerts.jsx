// "Alerts" dialog: phone and desktop alerts on this device, email alerts, and other devices.
import { useCallback, useEffect, useState } from 'react';
import { BellRing, Mail, MonitorSmartphone, Send } from 'lucide-react';
import { useApp } from '../context.jsx';
import { api } from '../lib/api.js';
import { ago } from '../lib/format.js';
import { useAction, useApi } from '../lib/hooks.js';
import { alertSupport, thisDevice, turnOffAlerts, turnOnAlerts } from '../lib/alerts.js';
import { Button, ErrorBox, Loading, Modal, Toggle } from './ui.jsx';

// Why alerts can't be turned on in this browser, and what to do about it.
const PROBLEM = {
  insecure:
    'Alerts need the online https:// address. They do not work on the office Wi-Fi address.',
  install:
    'On iPhone and iPad, add the app to your Home Screen first (Share, then Add to Home Screen). Open it from there and turn alerts on.',
  unsupported: 'This browser cannot show alerts. Try Chrome, Edge, Safari or Firefox.',
  blocked:
    "Alerts are blocked for this site. Allow notifications for it in your browser's settings, then open this again.",
};

// One setting: icon, title with an explanation, and its switch or button.
function Setting({ icon: Icon, title, children, control }) {
  return (
    <div className="setting">
      <span className="setting-ic">
        <Icon size={18} />
      </span>
      <div className="grow">
        <b>{title}</b>
        <p>{children}</p>
      </div>
      {control}
    </div>
  );
}

export function AlertsModal({ onClose }) {
  const { user, toast, isAdmin } = useApp();
  const { data, error, reload } = useApi('/alerts');
  const [run, busy] = useAction(toast);
  const [here, setHere] = useState(undefined); // this browser's address, null when off
  const look = useCallback(() => thisDevice().then(setHere, () => setHere(null)), []);
  useEffect(() => {
    look();
  }, [look]);

  const problem = PROBLEM[alertSupport()];
  const mine = data?.devices.find((d) => d.tail === here);
  const others = data?.devices.filter((d) => d !== mine) || [];
  // Runs a change, then reads the state again whether or not it worked.
  const change = async (fn, done) => {
    await run(fn, done);
    await look();
    reload();
  };
  const test = async () => {
    const { sent } = await api.post('/alerts/test');
    if (!sent) throw new Error('The alert could not be sent. Turn alerts off and on again.');
  };
  return (
    <Modal title="Alerts" onClose={onClose}>
      {error && !data && <ErrorBox error={error} onRetry={reload} />}
      {!data || here === undefined ? (
        !error && <Loading />
      ) : (
        <>
          <p className="app-lead">
            Approvals, payslips and everything else in your bell menu, wherever you are.
          </p>
          <Setting
            icon={BellRing}
            title="Alerts on this device"
            control={
              !problem && (
                <Toggle
                  label="Alerts on this device"
                  on={Boolean(mine)}
                  disabled={busy}
                  onChange={(on) =>
                    on
                      ? change(() => turnOnAlerts(user.id), 'Alerts are on for this device')
                      : change(turnOffAlerts, 'Alerts are off for this device')
                  }
                />
              )
            }
          >
            {problem ||
              (mine
                ? 'On. They arrive even when HRMS is closed, and stop when you sign out.'
                : 'Shows new notifications on this device, even when HRMS is closed.')}
          </Setting>
          {mine && (
            <div className="setting-more">
              <Button
                size="sm"
                icon={Send}
                loading={busy}
                onClick={() => run(test, 'Test alert sent')}
              >
                Send a test alert
              </Button>
            </div>
          )}
          <Setting
            icon={Mail}
            title="Email alerts"
            control={
              data.email.ready && (
                <Toggle
                  label="Email alerts"
                  on={data.email.on}
                  disabled={busy}
                  onChange={(email) =>
                    change(
                      () => api.put('/alerts', { email }),
                      email ? 'Email alerts are on' : 'Email alerts are off',
                    )
                  }
                />
              )
            }
          >
            {data.email.ready
              ? `Sent to ${data.email.address} when you have not read something in HRMS after 5 minutes.`
              : isAdmin
                ? 'Not set up yet. Add the company mail account in Settings, under Email Alerts.'
                : 'Not set up by your company yet.'}
          </Setting>
          {others.length > 0 && (
            <>
              <h4 className="setting-head">Your other devices</h4>
              {others.map((d) => (
                <Setting
                  key={d.id}
                  icon={MonitorSmartphone}
                  title={d.label || 'Another device'}
                  control={
                    <Button
                      size="sm"
                      loading={busy}
                      onClick={() => change(() => api.del(`/alerts/devices/${d.id}`), 'Removed')}
                    >
                      Turn off
                    </Button>
                  }
                >
                  Turned on {ago(d.since)}
                </Setting>
              ))}
            </>
          )}
        </>
      )}
    </Modal>
  );
}
