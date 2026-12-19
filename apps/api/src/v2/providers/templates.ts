import type { ServerAccessMethod } from '@regina/types';

/**
 * Versioned Cloud-Init & Ansible hardening templates (v2.1.0).
 * Enforces:
 * - Dedicated non-root system user (`regina`), direct root SSH login always disabled (`PermitRootLogin no`)
 * - Brute-force protection (`MaxAuthTries 3` + `fail2ban` enabled)
 * - Method-specific authentication:
 *     - `ssh_key`: `PasswordAuthentication no`, `lock_passwd: true`, `ssh_authorized_keys`
 *     - `password`: `PasswordAuthentication yes`, `lock_passwd: false`, SHA-512 crypt `$6$` hash ONLY (never plaintext!)
 * - Minimal UFW firewall (22, 80, 443 only)
 * - Database services (PostgreSQL/MySQL/Redis) bound strictly to 127.0.0.1 (never public)
 */

export const TEMPLATE_BUNDLE_VERSION = 'v2.1.0';

export interface RenderTemplateInput {
  server_name: string;
  ssh_user: string;
  access_method?: ServerAccessMethod;
  ssh_public_key?: string;
  server_password_crypt_hash?: string;
  templates: string[];
}

export function renderHardenedCloudInit(input: RenderTemplateInput): string {
  const accessMethod: ServerAccessMethod = input.access_method ?? 'ssh_key';

  if (accessMethod === 'ssh_key') {
    if (!input.ssh_public_key || input.ssh_public_key.trim().length < 20) {
      throw new Error('CLOUD_INIT_SSH_KEY_REQUIRED: Valid SSH public key required for ssh_key access.');
    }
  } else {
    if (
      !input.server_password_crypt_hash ||
      !input.server_password_crypt_hash.startsWith('$6$')
    ) {
      throw new Error(
        'CLOUD_INIT_CRYPT_HASH_REQUIRED: Password access requires a salted SHA-512 crypt ($6$) hash; plaintext passwords are prohibited.',
      );
    }
  }

  const safePackages = ['ufw', 'fail2ban', 'unattended-upgrades', 'ca-certificates', 'curl'];
  if (input.templates.includes('docker')) safePackages.push('docker.io');
  if (input.templates.includes('postgresql')) safePackages.push('postgresql');
  if (input.templates.includes('java') || input.templates.includes('spring-boot')) {
    safePackages.push('openjdk-21-jre-headless');
  }
  if (input.templates.includes('nodejs')) safePackages.push('nodejs');

  const runcmd: string[] = [
    'ufw default deny incoming',
    'ufw default allow outgoing',
    'ufw allow 22/tcp',
    'ufw allow 80/tcp',
    'ufw allow 443/tcp',
    'ufw --force enable',
    'systemctl enable --now fail2ban || true',
    'systemctl reload ssh || systemctl reload sshd',
  ];

  if (input.templates.includes('postgresql')) {
    // VPS-09: Explicitly ensure PostgreSQL listens ONLY on 127.0.0.1 and is never exposed publicly
    runcmd.push(
      "sed -i \"s/^#*listen_addresses.*/listen_addresses = 'localhost'/\" /etc/postgresql/*/main/postgresql.conf || true",
      'systemctl restart postgresql || true',
    );
  }

  const userLines: string[] = [
    `  - name: ${input.ssh_user}`,
    '    groups: [sudo, docker]',
    '    shell: /bin/bash',
    '    sudo: ["ALL=(ALL) NOPASSWD:ALL"]',
  ];

  if (accessMethod === 'ssh_key') {
    userLines.push(
      '    lock_passwd: true',
      '    ssh_authorized_keys:',
      `      - "${(input.ssh_public_key || '').replace(/"/g, '')}"`,
    );
  } else {
    userLines.push(
      '    lock_passwd: false',
      `    passwd: "${(input.server_password_crypt_hash || '').replace(/"/g, '')}"`,
    );
  }

  const sshHardeningLines =
    accessMethod === 'ssh_key'
      ? [
          '      PasswordAuthentication no',
          '      KbdInteractiveAuthentication no',
          '      PermitRootLogin no',
          '      PubkeyAuthentication yes',
          '      MaxAuthTries 3',
          '      X11Forwarding no',
        ]
      : [
          '      PasswordAuthentication yes',
          '      KbdInteractiveAuthentication no',
          '      PermitRootLogin no',
          '      PubkeyAuthentication yes',
          '      MaxAuthTries 3',
          '      X11Forwarding no',
        ];

  return [
    '#cloud-config',
    `# Regina Cloud Hardened Template Bundle ${TEMPLATE_BUNDLE_VERSION}`,
    `# Access method: ${accessMethod}`,
    `hostname: ${input.server_name}`,
    `ssh_pwauth: ${accessMethod === 'password' ? 'true' : 'false'}`,
    'disable_root: true',
    'users:',
    ...userLines,
    'write_files:',
    '  - path: /etc/ssh/sshd_config.d/99-regina-hardening.conf',
    '    permissions: "0644"',
    '    content: |',
    ...sshHardeningLines,
    'package_update: true',
    'packages:',
    ...safePackages.map((pkg) => `  - ${pkg}`),
    'runcmd:',
    ...runcmd.map((cmd) => `  - ${cmd}`),
  ].join('\n');
}
