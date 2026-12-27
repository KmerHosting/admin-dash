import { For, Show } from 'solid-js';
import { Button, InlineNotification, Table, TableBody, TableCell, TableContainer, TableHead, TableHeader, TableRow } from '@/carbon';
import { authRequest } from '@/lib/api';
import { useCanWrite } from '@/lib/permissions';
import type { OAuthClient, OAuthConnection } from '@/lib/admin-types';
import { TableSkeleton } from './Skeletons';
import { State } from './StatusDot';

function date(value: string | null) {
  return value ? new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) : '—';
}

export function McpConnectionsPanel(props: {
  clients: OAuthClient[];
  connections: OAuthConnection[];
  loading: boolean;
  onRefresh: () => Promise<void>;
}) {
  const canWrite = useCanWrite();
  const revoke = async (id: string) => {
    await authRequest('/admin/oauth/revoke', { tokenId: id });
    await props.onRefresh();
  };
  // Unapproved (dynamically registered) clients never receive terminal, root credential or
  // reinstall scopes. Approve only a client whose redirect host you have checked.
  const setApproved = async (clientId: string, approved: boolean) => {
    await authRequest('/admin/oauth/approve', { clientId, approved });
    await props.onRefresh();
  };

  return (
    <Show when={!props.loading} fallback={<TableSkeleton columns={6} label="Loading MCP connections" />}>
      <div class="admin-mcp-connections">
        <p>OAuth connections created by ChatGPT, Claude, Gemini and other MCP clients. Revoking a token immediately blocks API and MCP access. Terminal, root credential and reinstall scopes are only granted to clients approved here.</p>
        <Show when={!props.clients.length && !props.connections.length}>
          <InlineNotification kind="info" lowContrast hideCloseButton title="No MCP connections" subtitle="Users will appear here after they connect an MCP client." />
        </Show>
        <Show when={props.clients.length}>
          <TableContainer title="Registered MCP clients">
            <Table size="lg">
              <TableHead><TableRow><TableHeader>Client</TableHeader><TableHeader>Redirect URIs</TableHeader><TableHeader>Registered</TableHeader><TableHeader>Status</TableHeader><TableHeader>Sensitive scopes</TableHeader></TableRow></TableHead>
              <TableBody>
                <For each={props.clients}>
                  {(client) => (
                    <TableRow>
                      <TableCell><strong>{client.client_name}</strong><br /><small>{client.client_id}</small></TableCell>
                      <TableCell>{client.redirect_uris.join(', ')}</TableCell>
                      <TableCell>{date(client.created_at)}</TableCell>
                      <TableCell><State type={client.revoked_at ? 'red' : 'green'}>{client.revoked_at ? 'revoked' : 'active'}</State></TableCell>
                      <TableCell>
                        <State type={client.approved_at ? 'green' : 'warm-gray'}>{client.approved_at ? 'approved' : 'unverified'}</State>
                        <Show when={canWrite() && !client.revoked_at}>
                          <br /><Button size="sm" kind={client.approved_at ? 'danger--tertiary' : 'tertiary'} onClick={() => void setApproved(client.client_id, !client.approved_at)}>{client.approved_at ? 'Withdraw approval' : 'Approve'}</Button>
                        </Show>
                      </TableCell>
                    </TableRow>
                  )}
                </For>
              </TableBody>
            </Table>
          </TableContainer>
        </Show>
        <Show when={props.connections.length}>
          <TableContainer title="Active and recent user tokens">
            <Table size="lg">
              <TableHead><TableRow><TableHeader>User</TableHeader><TableHeader>Client</TableHeader><TableHeader>Scopes</TableHeader><TableHeader>Last used</TableHeader><TableHeader>Expires</TableHeader><TableHeader>Action</TableHeader></TableRow></TableHead>
              <TableBody>
                <For each={props.connections}>
                  {(connection) => (
                    <TableRow>
                      <TableCell>{connection.user_id}</TableCell>
                      <TableCell>{props.clients.find((client) => client.client_id === connection.client_id)?.client_name || connection.client_id}</TableCell>
                      <TableCell>{connection.scopes.join(', ')}</TableCell>
                      <TableCell>{date(connection.last_used_at)}</TableCell>
                      <TableCell>{date(connection.expires_at)}</TableCell>
                      <TableCell>
                        <Show when={!connection.revoked_at} fallback={<State type="red">revoked</State>}>
                          <Show when={canWrite()} fallback="—">
                            <Button size="sm" kind="danger--tertiary" onClick={() => void revoke(connection.id)}>Revoke</Button>
                          </Show>
                        </Show>
                      </TableCell>
                    </TableRow>
                  )}
                </For>
              </TableBody>
            </Table>
          </TableContainer>
        </Show>
      </div>
    </Show>
  );
}
