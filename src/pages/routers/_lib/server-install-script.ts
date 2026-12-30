export type ServerInstallInfo = {
  name: string;
  endpointHost: string;
  wireguardPort: number;
  tunnelSubnet: string;
  serverTunnelIp: string;
  radiusSecret: string;
  registrationToken: string;
  siteUrl: string;
};

// Values interpolated below are validated server-side (host, port, subnet) or
// generated (hex secrets), so they cannot break out of the single quotes.
const FR_DIR = "/etc/freeradius/3.0";

function buildRestModule(siteUrl: string, token: string): string {
  const jsonBody = (fields: string[]) => `{ ${fields.join(", ")} }`;
  const authorizeBody = jsonBody([
    '"User-Name": "%{User-Name}"',
    '"NAS-Identifier": "%{NAS-Identifier}"',
    '"NAS-IP-Address": "%{NAS-IP-Address}"',
  ]);
  const accountingBody = jsonBody([
    '"User-Name": "%{User-Name}"',
    '"Acct-Session-Id": "%{Acct-Session-Id}"',
    '"Acct-Status-Type": "%{Acct-Status-Type}"',
    '"NAS-Identifier": "%{NAS-Identifier}"',
    '"NAS-IP-Address": "%{NAS-IP-Address}"',
    '"Framed-IP-Address": "%{Framed-IP-Address}"',
    '"Called-Station-Id": "%{Called-Station-Id}"',
    '"Calling-Station-Id": "%{Calling-Station-Id}"',
    '"Acct-Session-Time": "%{Acct-Session-Time}"',
    '"Acct-Input-Octets": "%{Acct-Input-Octets}"',
    '"Acct-Output-Octets": "%{Acct-Output-Octets}"',
    '"Acct-Input-Gigawords": "%{Acct-Input-Gigawords}"',
    '"Acct-Output-Gigawords": "%{Acct-Output-Gigawords}"',
    '"Acct-Terminate-Cause": "%{Acct-Terminate-Cause}"',
  ]);

  return `rest billing_rest {
    connect_uri = "${siteUrl}"
    connect_timeout = 4.0
    timeout = 8.0

    authorize {
        uri = "${siteUrl}/api/radius/authorize"
        method = 'post'
        body = 'json'
        data = '${authorizeBody}'
        auth = 'basic'
        username = 'server'
        password = '${token}'
    }

    accounting {
        uri = "${siteUrl}/api/radius/accounting"
        method = 'post'
        body = 'json'
        data = '${accountingBody}'
        auth = 'basic'
        username = 'server'
        password = '${token}'
    }
}`;
}

function buildVirtualServer(info: ServerInstallInfo): string {
  return `server billing {
    client billing_routers {
        ipaddr = ${info.tunnelSubnet}
        secret = ${info.radiusSecret}
        shortname = billing-routers
    }

    listen {
        type = auth
        ipaddr = ${info.serverTunnelIp}
        port = 1812
    }

    listen {
        type = acct
        ipaddr = ${info.serverTunnelIp}
        port = 1813
    }

    authorize {
        preprocess
        billing_rest
        pap
        chap
        mschap
    }

    authenticate {
        Auth-Type PAP {
            pap
        }
        Auth-Type CHAP {
            chap
        }
        Auth-Type MS-CHAP {
            mschap
        }
    }

    preacct {
        preprocess
        acct_unique
    }

    accounting {
        billing_rest
    }

    session {
    }

    post-auth {
        Post-Auth-Type REJECT {
            attr_filter.access_reject
        }
    }
}`;
}

function buildAgent(siteUrl: string): string {
  return `#!/usr/bin/env bash
# Syncs router peers and reports WireGuard / FreeRADIUS health to the billing dashboard.
. /etc/billing-agent/agent.env

# Peers onboarded through the dashboard. Only peers this agent added are ever
# removed, so manually added peers are left alone.
managed=/etc/billing-agent/managed-peers
touch "$managed"
if desired=$(curl -fsS --max-time 10 "${siteUrl}/api/servers/peers" -H "Authorization: Bearer $BILLING_TOKEN"); then
  while read -r key ip; do
    [ -n "$key" ] && [ -n "$ip" ] && wg set wg0 peer "$key" allowed-ips "$ip/32" 2>/dev/null
  done <<< "$desired"
  while read -r key; do
    [ -n "$key" ] || continue
    grep -qF "$key " <<< "$desired" || wg set wg0 peer "$key" remove 2>/dev/null
  done < "$managed"
  awk '{ print $1 }' <<< "$desired" > "$managed"
fi

wg_active=false
radius_active=false
systemctl is-active --quiet wg-quick@wg0 && wg_active=true
systemctl is-active --quiet freeradius && radius_active=true

peers=$(wg show wg0 peers 2>/dev/null | wc -l)
now=$(date +%s)
connected=$(wg show wg0 latest-handshakes 2>/dev/null | awk -v now="$now" '$2 > 0 && now - $2 < 180 { c++ } END { print c + 0 }')
# Per-router handshake age in seconds (-1 = never), so the dashboard can verify each tunnel.
handshakes=$(wg show wg0 latest-handshakes 2>/dev/null | awk -v now="$now" 'BEGIN { ORS = "" } { age = ($2 > 0) ? now - $2 : -1; printf "%s{\\"key\\":\\"%s\\",\\"ageSeconds\\":%d}", (n++ ? "," : ""), $1, age }')

curl -fsS --max-time 10 -X POST "${siteUrl}/api/servers/heartbeat" \\
  -H "Authorization: Bearer $BILLING_TOKEN" \\
  -H "Content-Type: application/json" \\
  -d "{\\"wireguardActive\\":$wg_active,\\"radiusActive\\":$radius_active,\\"peerCount\\":$peers,\\"connectedPeers\\":$connected,\\"handshakes\\":[$handshakes]}" \\
  > /dev/null`;
}

function heredoc(path: string, body: string, mode: string, owner?: string): string {
  const lines = [`cat > ${path} <<'BILLING_EOF'`, body, "BILLING_EOF", `chmod ${mode} ${path}`];
  if (owner) lines.push(`chown ${owner} ${path}`);
  return lines.join("\n");
}

/** Builds the bash script an admin pastes on a fresh Ubuntu/Debian server. */
export function buildServerInstallScript(info: ServerInstallInfo): string {
  const { siteUrl, registrationToken, wireguardPort, serverTunnelIp, tunnelSubnet } = info;
  const prefix = tunnelSubnet.split("/")[1] ?? "24";

  const sections: string[] = [
    `#!/usr/bin/env bash
# Billing network server installer for "${info.name}"
# Installs WireGuard + FreeRADIUS and links them to your billing dashboard.
# Run as root on a fresh Ubuntu 22.04+ or Debian 12+ server. Safe to re-run.
set -euo pipefail

if [ "$(id -u)" -ne 0 ]; then echo "Please run as root (sudo -i)"; exit 1; fi

echo "==> [1/6] Checking the billing dashboard is reachable"
curl -fsS --max-time 10 -o /dev/null -X POST '${siteUrl}/api/servers/heartbeat' \\
  -H 'Authorization: Bearer ${registrationToken}' -H 'Content-Type: application/json' -d '{}' \\
  || { echo "Cannot reach the billing dashboard or the token is invalid."; exit 1; }

echo "==> [2/6] Installing packages"
export DEBIAN_FRONTEND=noninteractive
apt-get update -y
apt-get install -y wireguard freeradius freeradius-rest curl

echo "==> [3/6] Configuring WireGuard (wg0)"
umask 077
mkdir -p /etc/wireguard
if [ ! -f /etc/wireguard/server_private.key ]; then
  wg genkey | tee /etc/wireguard/server_private.key | wg pubkey > /etc/wireguard/server_public.key
fi
# Never overwrite an existing config: it may already contain router peers.
if [ ! -f /etc/wireguard/wg0.conf ]; then
  cat > /etc/wireguard/wg0.conf <<WG_EOF
[Interface]
Address = ${serverTunnelIp}/${prefix}
ListenPort = ${wireguardPort}
PrivateKey = $(cat /etc/wireguard/server_private.key)
WG_EOF
fi
chmod 600 /etc/wireguard/wg0.conf
systemctl enable --now wg-quick@wg0

if command -v ufw > /dev/null && ufw status | grep -q "Status: active"; then
  ufw allow ${wireguardPort}/udp
  ufw allow in on wg0 to any port 1812,1813 proto udp
fi`,

    `echo "==> [4/6] Configuring FreeRADIUS"
${heredoc(`${FR_DIR}/mods-available/billing_rest`, buildRestModule(siteUrl, registrationToken), "640", "root:freerad")}
${heredoc(`${FR_DIR}/sites-available/billing`, buildVirtualServer(info), "640", "root:freerad")}
ln -sf ${FR_DIR}/mods-available/billing_rest ${FR_DIR}/mods-enabled/billing_rest
ln -sf ${FR_DIR}/sites-available/billing ${FR_DIR}/sites-enabled/billing
# This server only authenticates via the billing system
rm -f ${FR_DIR}/sites-enabled/default ${FR_DIR}/sites-enabled/inner-tunnel
freeradius -C -d ${FR_DIR} > /dev/null || { echo "FreeRADIUS configuration check failed"; exit 1; }
systemctl enable freeradius
systemctl restart freeradius`,

    `echo "==> [5/6] Registering this server with the billing dashboard"
mkdir -p /etc/billing-agent
${heredoc("/etc/billing-agent/agent.env", `BILLING_TOKEN='${registrationToken}'`, "600")}
curl -fsS --max-time 15 -X POST '${siteUrl}/api/servers/register' \\
  -H 'Authorization: Bearer ${registrationToken}' -H 'Content-Type: application/json' \\
  -d "{\\"publicKey\\":\\"$(cat /etc/wireguard/server_public.key)\\",\\"hostname\\":\\"$(hostname)\\"}" > /dev/null`,

    `echo "==> [6/6] Starting the status reporter (every minute)"
${heredoc("/usr/local/bin/billing-agent.sh", buildAgent(siteUrl), "755")}
${heredoc("/etc/systemd/system/billing-agent.service", "[Unit]\nDescription=Report status to billing dashboard\n\n[Service]\nType=oneshot\nExecStart=/usr/local/bin/billing-agent.sh", "644")}
${heredoc("/etc/systemd/system/billing-agent.timer", "[Unit]\nDescription=Billing status reporter\n\n[Timer]\nOnBootSec=15s\nOnUnitActiveSec=60s\n\n[Install]\nWantedBy=timers.target", "644")}
systemctl daemon-reload
systemctl enable --now billing-agent.timer
systemctl start billing-agent.service || true

echo ""
echo "Done. WireGuard public key: $(cat /etc/wireguard/server_public.key)"
echo "Return to the billing dashboard: this server should show as Online within a minute."`,
  ];

  return sections.join("\n\n") + "\n";
}
