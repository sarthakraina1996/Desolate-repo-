// The files the kit writes on the server, as text.
export const PLACES = { app: '/opt/bright-board', etc: '/etc/bright-board', home: '/var/lib/bright-board', kit: '/var/lib/bright-board-kit', cmd: '/usr/local/bin/bright-board', caddy: '/etc/caddy/Caddyfile' };
export const USER = 'brightboard', MARK = '# Written by the Bright Board setup kit.';
const P = PLACES;

export const command = () => `#!/bin/sh
${MARK}
exec ${P.app}/current/runtime/node --disable-warning=ExperimentalWarning ${P.app}/current/kit/cli.js "$@"
`;

export const units = () => ({
  'bright-board.service': `${MARK} Changes here are replaced by an update.
[Unit]
Description=Bright Board
After=network-online.target
Wants=network-online.target
StartLimitIntervalSec=0

[Service]
User=${USER}
Group=${USER}
WorkingDirectory=${P.app}/current
EnvironmentFile=${P.etc}/server.env
Environment=BB_DATA_DIR=${P.home}/data
ExecStart=${P.app}/current/runtime/node --disable-warning=ExperimentalWarning server/index.js
Restart=always
RestartSec=3
TimeoutStopSec=15
UMask=0077
LimitNOFILE=65536
NoNewPrivileges=yes
ProtectSystem=strict
ReadWritePaths=${P.home}
ProtectHome=yes
PrivateTmp=yes
PrivateDevices=yes
ProtectKernelTunables=yes
ProtectKernelModules=yes
ProtectControlGroups=yes
RestrictSUIDSGID=yes
RestrictAddressFamilies=AF_INET AF_INET6 AF_UNIX AF_NETLINK
CapabilityBoundingSet=
SystemCallArchitectures=native

[Install]
WantedBy=multi-user.target
`,
  'bright-board-backup.service': `${MARK}
[Unit]
Description=Bright Board backup
After=network-online.target

[Service]
Type=oneshot
ExecStart=${P.cmd} backup --timer
Nice=10
IOSchedulingClass=idle
TimeoutStartSec=12h
`,
  'bright-board-backup.timer': `${MARK}
[Unit]
Description=Bright Board backup, every hour

[Timer]
OnCalendar=hourly
RandomizedDelaySec=10min
Persistent=true

[Install]
WantedBy=timers.target
`,
  'bright-board-watch.service': `${MARK}
[Unit]
Description=Is Bright Board well

[Service]
Type=oneshot
ExecStart=${P.cmd} watch
TimeoutStartSec=4min
`,
  'bright-board-watch.timer': `${MARK}
[Unit]
Description=Looks after Bright Board every five minutes

[Timer]
OnBootSec=2min
OnUnitActiveSec=5min
AccuracySec=15s

[Install]
WantedBy=timers.target
`,
});

export const caddyfile = ({ address, acmeCa, acmeRoot }) => `${MARK} Changes here are replaced by “bright-board change address”.
${acmeCa ? `{\n\tacme_ca ${acmeCa}\n${acmeRoot ? `\tacme_ca_root ${acmeRoot}\n` : ''}}\n` : ''}${address} {
	encode zstd gzip
	header -Server
	reverse_proxy 127.0.0.1:4100
}
`;
