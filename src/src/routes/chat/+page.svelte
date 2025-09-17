<script lang="ts">
	import { onMount, onDestroy } from 'svelte';
	import { goto } from '$app/navigation';
	import { base } from '$app/paths';
	import { writable, get } from 'svelte/store';
  
	import type {
	  Channel,
	  Attachment,
	  DefaultGenerics,
	  FormatMessageResponse
	} from 'stream-chat';
	import type { LoadData } from './+page';
  
	
	export let data: LoadData;
  
	
	import { auth } from '$lib/firebase';
	import { signOut as fbSignOut } from 'firebase/auth';
  
	// -------------------------------
	// Helpers for channel display
	// -------------------------------
	function channelDisplayName(ch: Channel, currentUserId: string) {
	  if (ch.data?.name) return String(ch.data.name);
  
	  const members = Object.values(ch.state.members || {});
	  const others = members.filter((m) => m.user?.id !== currentUserId);
  
	  if (others.length === 1) {
		const u = others[0].user;
		return (u?.name || u?.email || u?.id || 'Direct message') as string;
	  }
	  if (others.length > 1) {
		return others
		  .map((m) => (m.user?.name || m.user?.email || m.user?.id || 'User') as string)
		  .join(', ');
	  }
	  return ch.cid;
	}
  
	function channelAvatarUrl(ch: Channel, currentUserId: string) {
	  if (ch.data?.image) return String(ch.data.image);
	  const members = Object.values(ch.state.members || {});
	  const other = members.find((m) => m.user?.id !== currentUserId)?.user;
	  if (other?.image) return String(other.image);
	  const label = channelDisplayName(ch, currentUserId);
	  return `https://getstream.io/random_png/?name=${encodeURIComponent(label)}`;
	}
  
	// -------------------------------
	// Chat state
	// -------------------------------
	let isSending = false;
	let message = '';
  
	let activeChannel: Channel<DefaultGenerics> | null = null;
	const channelsStore = writable<{ [key: string]: Channel<DefaultGenerics> }>({});
  
	let isModalOpen = false;
	let editingMessage: FormatMessageResponse<DefaultGenerics> | null = null;
	let editedText = '';
  
	let searchTerm = '';
	let filteredChannels: Channel<DefaultGenerics>[] = [];
  
	function isOwnMessage(msg: FormatMessageResponse<DefaultGenerics>): boolean {
	  return msg.user?.id === data.userId;
	}
  
	function imageUrlForMessage(
	  msg: FormatMessageResponse<DefaultGenerics>
	): Attachment[] {
	  return (msg.attachments?.filter((a) => a.type === 'image') ?? []) as Attachment[];
	}
  
	function formatDate(d: Date | string): string {
	  const date = typeof d === 'string' ? new Date(d) : d;
	  return date.toLocaleDateString('en');
	}
  
	function formatTimeOnly(d: Date | string): string {
	  const date = typeof d === 'string' ? new Date(d) : d;
	  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
	}
  
	async function sendMessage() {
	  if (isSending || message.trim().length === 0 || !activeChannel) return;
	  isSending = true;
	  try {
		const response = await activeChannel.sendMessage({ text: message });
  
		
		const _formatted = {
		  ...response.message,
		  created_at: new Date(response.message.created_at ?? Date.now()),
		  updated_at: new Date(response.message.updated_at ?? Date.now()),
		  deleted_at: response.message.deleted_at ? new Date(response.message.deleted_at) : null,
		  pinned_at: response.message.pinned_at ? new Date(response.message.pinned_at) : null
		} as FormatMessageResponse<DefaultGenerics>;
  
		message = '';
	  } catch (e) {
		console.error('Send failed', e);
	  } finally {
		isSending = false;
	  }
	}
  
	
	$: if (activeChannel?.state.messages.length) {
	  setTimeout(() => {
		const el = document.querySelector('.messageList');
		el?.scrollTo(0, el.scrollHeight);
	  }, 0);
	}
  
	function handleTyping() {
	  activeChannel?.markRead().catch(console.error);
	}
  
	function handleKeyDown(event: KeyboardEvent) {
	  if (event.key === 'Enter' && !event.shiftKey) {
		event.preventDefault();
		sendMessage();
	  }
	}
  
	function openEditModal(msg: FormatMessageResponse<DefaultGenerics>) {
	  if (isOwnMessage(msg)) {
		editingMessage = msg;
		editedText = msg.text ?? '';
		isModalOpen = true;
	  }
	}
  
	function closeModal() {
	  isModalOpen = false;
	  editingMessage = null;
	  editedText = '';
	}
  
	async function saveEditedMessage() {
	  if (editingMessage && editedText.trim().length > 0 && activeChannel) {
		try {
		  const response = await data.client.updateMessage({
			id: editingMessage.id!,
			text: editedText
		  });
  
		  const index = activeChannel.state.messages.findIndex((m) => m.id === editingMessage.id);
		  if (index !== -1) {
			const updated = {
			  ...response.message,
			  created_at: new Date(response.message.created_at ?? Date.now()),
			  updated_at: new Date(response.message.updated_at ?? Date.now()),
			  deleted_at: response.message.deleted_at ? new Date(response.message.deleted_at) : null,
			  pinned_at: response.message.pinned_at ? new Date(response.message.pinned_at) : null
			} as FormatMessageResponse<DefaultGenerics>;
			activeChannel.state.messages[index] = updated;
		  }
  
		  closeModal();
		} catch (e) {
		  console.error('Update failed:', e);
		}
	  }
	}
  
	async function deleteMessage() {
	  if (editingMessage?.id && activeChannel) {
		const index = activeChannel.state.messages.findIndex((m) => m.id === editingMessage.id);
		const existing = activeChannel.state.messages[index];
  
		if (existing?.deleted_at) {
		  console.warn('Message already deleted.');
		  closeModal();
		  return;
		}
  
		try {
		  const deleted = await data.client.deleteMessage(editingMessage.id);
  
		  const updated = {
			...deleted.message,
			created_at: new Date(deleted.message.created_at ?? Date.now()),
			updated_at: new Date(deleted.message.updated_at ?? Date.now()),
			deleted_at: deleted.message.deleted_at ? new Date(deleted.message.deleted_at) : null,
			pinned_at: deleted.message.pinned_at ? new Date(deleted.message.pinned_at) : null
		  } as FormatMessageResponse<DefaultGenerics>;
  
		  if (index !== -1) {
			activeChannel.state.messages[index] = updated;
		  }
  
		  closeModal();
		} catch (e) {
		  console.error('Delete failed:', e);
		}
	  }
	}
  
	
	async function logout() {
	  try {
		await data.client.disconnectUser();
	  } finally {
		await fbSignOut(auth).catch(() => {});
		sessionStorage.clear();
		goto('/login');
	  }
	}
  
	// -------------------------------
	// Stream events
	// -------------------------------
	const onNewMessage = async (event: any) => {
	  if (!event?.cid) return;
	  const [type, id] = String(event.cid).split(':');
	  const ch = data.client.channel(type, id);
	  await ch.watch();
  
	  channelsStore.update((chs) => {
		chs[event.cid] = ch;
		return { ...chs };
	  });
  
	  if (activeChannel?.cid === event.cid) {
		activeChannel = ch;
	  }
	};
  
	const onDeletedMessage = async (event: any) => {
	  if (!event?.message || !activeChannel) return;
  
	  const index = activeChannel.state.messages.findIndex((m) => m.id === event.message.id);
	  if (index !== -1) {
		activeChannel.state.messages[index] = {
		  ...event.message,
		  created_at: new Date(event.message.created_at ?? Date.now()),
		  updated_at: new Date(event.message.updated_at ?? Date.now()),
		  deleted_at: event.message.deleted_at ? new Date(event.message.deleted_at) : null,
		  pinned_at: event.message.pinned_at ? new Date(event.message.pinned_at) : null
		} as FormatMessageResponse<DefaultGenerics>;
	  }
	};
  
	onMount(async () => {
	  
	  const allChannels = Object.values(data.channels);
	  if (allChannels.length > 0) {
		const [type, id] = allChannels[0].cid.split(':');
		const hydrated = data.client.channel(type, id);
		await hydrated.watch();
		activeChannel = hydrated;
	  }
  
	  channelsStore.set(data.channels);
  
	  data.client.on('message.new', onNewMessage);
	  data.client.on('message.deleted', onDeletedMessage);
	});
  
	onDestroy(() => {
	  data.client.off('message.new', onNewMessage);
	  data.client.off('message.deleted', onDeletedMessage);
	});
  
	$: filteredChannels = Object.values($channelsStore).filter((ch) =>
	  channelDisplayName(ch, data.userId).toLowerCase().includes(searchTerm.toLowerCase())
	);
  
	// -------------------------------
	// New / Group Chat dialog
	// -------------------------------
	let isCreateOpen = false;
	let userQuery = '';
	let userResults: Array<{ id: string; email?: string; name?: string; image?: string }> = [];
	let selectedIds = new Set<string>();
	let searching = false;
	let groupName = '';
  
	let searchTimer: ReturnType<typeof setTimeout> | null = null;
	let searchSeq = 0;
  
	function openCreateChatModal() {
	  isCreateOpen = true;
	  userQuery = '';
	  userResults = [];
	  selectedIds.clear();
	  searching = false;
	  groupName = '';
	}
  
	function closeCreate() {
	  isCreateOpen = false;
	}
  
	function toggleSelectUser(id: string) {
	  if (selectedIds.has(id)) selectedIds.delete(id);
	  else selectedIds.add(id);
	  selectedIds = new Set(selectedIds);
	}
  
	function queueSearch() {
	  if (searchTimer) clearTimeout(searchTimer);
	  searchTimer = setTimeout(runSearch, 250);
	}
  
	async function getAuthToken(): Promise<string | null> {
	  try {
		if (auth.currentUser) {
		  return await auth.currentUser.getIdToken();
		}
	  } catch {}
	  const tok = sessionStorage.getItem('userTokenId');
	  return tok || null;
	}
  
	async function runSearch() {
	  const q = userQuery.trim();
	  if (q.length < 2) {
		userResults = [];
		searching = false;
		return;
	  }
  
	  const seq = ++searchSeq;
	  searching = true;
  
	  
	  try {
		const url =
		  `${base || ''}/api/users/search?` +
		  new URLSearchParams({ q, exclude: data.userId, limit: '25' });
  
		const token = await getAuthToken();
		const headers: Record<string, string> = { accept: 'application/json' };
		if (token) headers.Authorization = `Bearer ${token}`;
  
		const res = await fetch(url, {
		  headers,
		  credentials: 'same-origin',
		  cache: 'no-store'
		});
  
		if (seq !== searchSeq) return;
  
		if (res.ok) {
		  const json = await res.json().catch(() => null);
		  const arr = Array.isArray(json) ? json : json?.users ?? [];
		  userResults = (arr as any[]).map((u: any) => ({
			id: String(u.id),
			name: u.name,
			email: u.email,
			image: u.image
		  }));
		  searching = false;
		  return; 
		} else {
		  const text = await res.text().catch(() => '');
		  console.warn('API /api/users/search failed:', res.status, text);
		}
	  } catch (e) {
		if ((e as any)?.name !== 'AbortError') {
		  console.error('API /api/users/search error:', e);
		}
	  }
  
	  
	  try {
		const filter: any = {
		  id: { $ne: data.userId },
		  $or: [
			{ name: { $autocomplete: q } },
			{ id: { $autocomplete: q } },
			{ email: { $autocomplete: q } }
		  ]
		};
		const sort = [{ last_active: -1 as const }];
		const options = { limit: 25 };
  
		const res = await data.client.queryUsers(filter, sort as any, options);
		if (seq !== searchSeq) return;
  
		userResults = (res.users ?? []).map((u: any) => ({
		  id: String(u.id),
		  name: u.name,
		  email: u.email,
		  image: u.image
		}));
	  } catch (e) {
		console.error('Stream queryUsers failed:', e);
		userResults = [];
	  } finally {
		if (seq === searchSeq) searching = false;
	  }
	}
  
	let creatingChat = false;
  
	async function createChatFromSelection() {
	  if (creatingChat || selectedIds.size === 0) return;
	  creatingChat = true;
  
	  try {
		const members = Array.from(new Set([data.userId, ...Array.from(selectedIds)]));
		const isGroup = members.length > 2 || groupName.trim().length > 0;
  
		const payload: any = {
		  members,
		  distinct: !isGroup, 
		  ...(isGroup && groupName.trim() ? { name: groupName.trim() } : {})
		};
  
		
		const ch = data.client.channel('messaging', payload);
		await ch.watch({ presence: true }); 
  
		channelsStore.update((chs) => ({ ...chs, [ch.cid]: ch }));
		activeChannel = ch;
		closeCreate();
	  } catch (e) {
		console.warn('Client create failed; trying server route…', e);
  
		
		try {
		  const token =
			(await auth.currentUser?.getIdToken().catch(() => null)) ||
			sessionStorage.getItem('userTokenId') ||
			'';
  
		  const res = await fetch(`${base || ''}/api/channels/create`, {
			method: 'POST',
			headers: {
			  'Content-Type': 'application/json',
			  ...(token ? { Authorization: `Bearer ${token}` } : {})
			},
			body: JSON.stringify({
			  type: 'messaging',
			  members: Array.from(new Set([data.userId, ...Array.from(selectedIds)])),
			  distinct: !(selectedIds.size >= 2 || groupName.trim().length > 0),
			  name: groupName.trim() || undefined
			}),
			credentials: 'same-origin'
		  });
  
		  if (!res.ok) {
			const text = await res.text().catch(() => '');
			throw new Error(`Server create failed: ${res.status} ${text}`);
		  }
  
		  const { cid, type, id } = await res.json();
		  const ch2 = data.client.channel(type, id);
		  await ch2.watch({ presence: true });
  
		  channelsStore.update((chs) => ({ ...chs, [ch2.cid]: ch2 }));
		  activeChannel = ch2;
		  closeCreate();
		} catch (e2) {
		  console.error('Server fallback failed:', e2);
		  alert('Could not create chat. Check /api/channels/create and Stream permissions.');
		}
	  } finally {
		creatingChat = false;
	  }
	}
  
	// -------------------------------
	// Sidebar current user helpers
	// -------------------------------
	function selfDisplayName(): string {
	  const u: any = data.client.user;
	  const fb = auth.currentUser;
	  return (u?.name || fb?.displayName || u?.id || fb?.email || 'You') as string;
	}
  
	function selfAvatarUrl(): string {
	  const u: any = data.client.user;
	  const fb = auth.currentUser;
	  const name = selfDisplayName();
	  return (u?.image || fb?.photoURL || `https://getstream.io/random_png/?name=${encodeURIComponent(name)}`) as string;
	}
  
	// -------------------------------
	// Remove/hide channel from list
	// -------------------------------
	let deletingCid: string | null = null;
  
	async function deleteChannelFromList(
	  ch: Channel<DefaultGenerics>,
	  e?: Event
	) {
	  e?.stopPropagation();
  
	  if (!ch || deletingCid) return;
  
	  const ok = confirm('Remove this chat from your list?');
	  if (!ok) return;
  
	  deletingCid = ch.cid;
	  try {
		const myId = data.userId;
		const isMember = !!ch.state.members?.[myId];
  
		try {
		  if (isMember) {
			await ch.removeMembers([myId]); 
		  } else {
			await ch.hide({ clear_history: false });
		  }
		} catch (err) {
		  console.warn('removeMembers failed, hiding instead…', err);
		  await ch.hide({ clear_history: false });
		}
  
		
		channelsStore.update((chs) => {
		  const copy = { ...chs };
		  delete copy[ch.cid];
		  return copy;
		});
  
		
		if (activeChannel?.cid === ch.cid) {
		  const remaining = Object.values(get(channelsStore));
		  activeChannel = remaining[0] ?? null;
		}
	  } catch (e3) {
		console.error('Could not remove/hide channel:', e3);
		alert('Could not remove this chat due to permissions.');
	  } finally {
		deletingCid = null;
	  }
	}
  </script>
  
  <main>
	{#if $channelsStore}
	  <section class="channelList">
		<div class="sidebar-header">
		 
		  <div class="meHeader" aria-label="Logged-in user">
			<img src={selfAvatarUrl()} alt={selfDisplayName()} />
  
			<div class="meText meGrow">
			  <div class="meName">{selfDisplayName()}</div>
			</div>
  
			<button
			  class="logoutBtn"
			  type="button"
			  aria-label="Log out"
			  on:click={logout}
			>
			  Logout
			</button>
		  </div>
  
		
		  <div class="headerRow underName">
			<h1 class="chats">Chats</h1>
			<button
			  class="newChatBtn"
			  type="button"
			  aria-label="Start new chat"
			  on:click={openCreateChatModal}
			>
			  New chat
			</button>
		  </div>
  
		  <div class="search-box">
			<input type="text" placeholder="Search" bind:value={searchTerm} />
		  </div>
		</div>
  
		
		<div class="channelListItems">
		  {#each filteredChannels as channel}
			<div class="channelRow">
			  <button
				class="channelPreview"
				class:activeChannelPreview={activeChannel === channel}
				type="button"
				on:click={async () => {
				  const [type, id] = channel.cid.split(':');
				  const ch = data.client.channel(type, id);
				  await ch.watch();
				  await ch.markRead();
				  activeChannel = ch;
				}}
			  >
				<img
				  src={channelAvatarUrl(channel, data.userId)}
				  alt={channelDisplayName(channel, data.userId)}
				/>
				<div>
				  <h2>
					{channelDisplayName(channel, data.userId)}
					{#if channel.cid !== activeChannel?.cid && channel.countUnread() > 0}
					  <span class="unreadBadge">{channel.countUnread()}</span>
					{/if}
				  </h2>
				  {#if channel.state.messages?.length}
					<p>{channel.state.messages.at(-1)?.text}</p>
				  {:else}
					<p><i>No messages</i></p>
				  {/if}
				</div>
			  </button>
  
			  <button
				class="trashBtn"
				type="button"
				aria-label="Remove chat"
				title="Remove chat"
				on:click={(e) => deleteChannelFromList(channel, e)}
			  >
				<svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true">
				  <path d="M9 3h6a1 1 0 0 1 1 1v2h4v2H4V6h4V4a1 1 0 0 1 1-1zm1 3h4V5h-4v1zM6 9h12l-1 11a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2L6 9zm5 3v7h2v-7h-2z"/>
				</svg>
			  </button>
			</div>
		  {/each}
		</div>
	  </section>
	{:else}
	  <p>Loading channels...</p>
	{/if}
  
	<section class="channelSection">
	  {#if activeChannel}
		<div class="channelHeader">
		  <div class="headerLeft">
			<img
			  src={channelAvatarUrl(activeChannel, data.userId)}
			  alt={channelDisplayName(activeChannel, data.userId)}
			/>
			<div class="titleBlock">
			  <h2>{channelDisplayName(activeChannel, data.userId)}</h2>
			  <p>
				{Object.keys(activeChannel.state.members || {}).length} members,
				{activeChannel.state.watcher_count ?? 0} online
			  </p>
			</div>
		  </div>
		</div>
  
		<div class="messageList">
		  {#each activeChannel.state.messages as msg}
			<div
			  class="messageContainer"
			  class:ownMessageContainer={isOwnMessage(msg)}
			>
			  <div
				class="message"
				class:ownMessage={isOwnMessage(msg)}
				role="button"
				tabindex="0"
				aria-label="Edit message"
				on:dblclick={() => openEditModal(msg)}
				on:keydown={(e) => {
				  if (e.key === 'Enter' || e.key === ' ') {
					e.preventDefault();
					openEditModal(msg);
				  }
				}}
			  >
				{#if msg.attachments?.length && msg.attachments?.length > 0}
				  <div
					class="messageImageContainer"
					class:multipleImages={msg.attachments?.length > 1}
				  >
					{#each imageUrlForMessage(msg) as image}
					  <img src={image.thumb_url} alt={msg.text} />
					{/each}
				  </div>
				{/if}
  
				<div class="messageBody">
				  <p class:deletedMessage={msg.deleted_at}>
					{msg.deleted_at ? 'This message was deleted' : msg.text}
				  </p>
				  <span class="edited-tag">
					{#if !msg.deleted_at && msg.updated_at && msg.created_at &&
					new Date(msg.updated_at).getTime() !== new Date(msg.created_at).getTime()}
					  Edited ·
					{/if}
					{formatTimeOnly(msg.updated_at ?? msg.created_at)}
				  </span>
				</div>
			  </div>
  
			  <div class="messageSignature">
				{#if !isOwnMessage(msg)}
				  <span>{msg.user?.name}</span>
				{/if}
				<span>{formatDate(msg.updated_at ?? msg.created_at)}</span>
			  </div>
			</div>
		  {/each}
		</div>
  
		<div class="messageComposer">
		  <input
			bind:value={message}
			type="text"
			on:change={handleTyping}
			on:keydown={handleKeyDown}
			placeholder="Enter your message here..."
			aria-label="Message input"
		  />
		  <button
			type="button"
			class:activeIcon={message.length > 0}
			on:click={sendMessage}
			aria-label="Send"
		  >
			<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.5" stroke="currentColor" aria-hidden="true">
			  <path stroke-linecap="round" stroke-linejoin="round" d="M6 12 3.269 3.125A59.769 59.769 0 0 1 21.485 12 59.768 59.768 0 0 1 3.27 20.875L5.999 12Zm0 0h7.5" />
			</svg>
		  </button>
		</div>
	  {:else}
		<div class="messageList emptyState">
			<h1>Start messaging using Svelte Chat App</h1>
		</div>
	  {/if}
	</section>
  
	{#if isModalOpen}
	  <div
		class="modalOverlay"
		role="dialog"
		aria-modal="true"
		aria-labelledby="editTitle"
		tabindex="0"
		on:click={closeModal}
		on:keydown={(e) => {
		  if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') {
			e.preventDefault();
			closeModal();
		  }
		}}
	  >
		<div
		  class="modalContent"
		  role="document"
		  tabindex="-1"
		  on:click|stopPropagation
		  on:keydown={(e) => { e.stopPropagation(); }}
		>
		  <div class="modalHeader">
			<h3 id="editTitle">Edit Message</h3>
			<button class="iconBtn" type="button" aria-label="Close" on:click={closeModal}>✕</button>
		  </div>
		  <textarea bind:value={editedText} aria-label="Edit message text"></textarea>
		  <div class="modalActions">
			<button on:click={saveEditedMessage} class="btn" type="button">Save</button>
			<button on:click={deleteMessage} class="deleteBtn" type="button">Delete</button>
			<button on:click={closeModal} class="btnGhost" type="button">Cancel</button>
		  </div>
		</div>
	  </div>
	{/if}
  
	{#if isCreateOpen}
	  <div
		class="modalOverlay"
		role="dialog"
		aria-modal="true"
		aria-labelledby="createTitle"
		tabindex="0"
		on:click={closeCreate}
		on:keydown={(e) => { if (e.key === 'Escape') closeCreate(); }}
	  >
		<div
		  class="modalContent"
		  role="document"
		  tabindex="-1"
		  on:click|stopPropagation
		  on:keydown={(e) => { e.stopPropagation(); }}
		>
		  <div class="modalHeader">
			<h3 id="createTitle">Start a new chat</h3>
			<button class="iconBtn" type="button" aria-label="Close" on:click={closeCreate}>✕</button>
		  </div>
  
		  <div class="field">
			<label class="label" for="user-search">Search users (email or name)</label>
			<input
			  id="user-search"
			  class="input"
			  type="text"
			  placeholder="Type at least 2 characters…"
			  bind:value={userQuery}
			  on:input={queueSearch}
			/>
		  </div>
  
		  <div class="results">
			{#if searching}
			  <p class="muted">Searching…</p>
			{:else if userQuery.trim().length < 2}
			  <p class="muted">Type at least 2 characters to search.</p>
			{:else if userResults.length === 0}
			  <p class="muted">No users found for “{userQuery}”.</p>
			{:else}
			  {#each userResults as u}
				<label class="user-row">
				  <input
					type="checkbox"
					checked={selectedIds.has(u.id)}
					on:change={() => toggleSelectUser(u.id)}
				  />
				  <img
					src={u.image || `https://getstream.io/random_png/?name=${encodeURIComponent(u.name || u.email || u.id)}`}
					alt=""
				  />
				  <div>
					<div class="name">{u.name || u.email || u.id}</div>
					{#if u.email}<div class="email">{u.email}</div>{/if}
				  </div>
				</label>
			  {/each}
			{/if}
		  </div>
  
		  {#if selectedIds.size >= 2}
			<div class="field">
			  <label class="label" for="group-name">Group name (optional)</label>
			  <input
				id="group-name"
				class="input"
				type="text"
				placeholder="e.g., Project Phoenix"
				bind:value={groupName}
			  />
			</div>
		  {/if}
  
		  <div class="modalActions">
			<button type="button" class="btn" on:click={createChatFromSelection} disabled={selectedIds.size === 0}>
			  Create chat
			</button>
			<button type="button" class="btnGhost" on:click={closeCreate}>Cancel</button>
		  </div>
		</div>
	  </div>
	{/if}
  </main>
  
  <style>
	:global(body) { margin: 0; }
	main {
	  display: grid;
	  width: 100dvw;
	  height: 100dvh;
	  grid-template-columns: 240px 1fr;
	  border: 1px solid rgba(53,53,53,255);
	}
  
	.channelList {
	  border-right: 3px solid rgba(53,53,53,255);
	  background-color: rgba(30,30,30,255);
	  display: flex;
	  flex-direction: column;
	}
	.channelSection { display: flex; flex-direction: column; max-height: 100dvh; }
  
	.sidebar-header { display: flex; flex-direction: column; gap: 1rem; padding: 1rem; background-color: #1e1e1e; color: white; }
	.headerRow { display: flex; align-items: center; justify-content: space-between; }
  
	.newChatBtn { padding: .4rem .7rem; border-radius: .5rem; border: 1px solid #444; background: #2a2a2a; color: white; cursor: pointer; }
  
	.search-box {
	  display: flex; width: 90%; align-items: center; gap: 0.2rem; background: #2c2c2c; padding: 0.5rem 1rem; border-radius: 0.7rem; margin: 0 auto;
	}
	.search-box input { border: none; background: transparent; outline: none; color: white; width: 100%; font-size: 0.9rem; }
  
	.channelListItems { display: flex; flex-direction: column; }
  
	.channelRow {
	  position: relative;
	  display: grid;
	  grid-template-columns: 1fr auto;
	  align-items: center;
	}
  
	.channelPreview {
	  display: flex; width: 100%; text-align: start; padding: 0.75rem 1rem; cursor: pointer;
	  background-color: #1e1e1e; border:0; border-bottom: 0.8px solid #aaa;
	}
	.channelPreview h2 { display: flex; align-items: center; justify-content: space-between; width: 100%; color: white; }
	.channelHeader h2 { color: white; font-size: 1.5rem; }
  
	.unreadBadge {
	  background: red; border-radius: 50%; padding: 0.25rem; width: 1.25rem; height: 1.25rem;
	  display: flex; align-items: center; justify-content: center; color: white; font-size: small;
	}
	.channelPreview > div { white-space: nowrap; overflow-x: clip; text-overflow: ellipsis; overflow-y: hidden; flex: 1; }
	.channelPreview img, .channelHeader img { width: 2.5rem; aspect-ratio: 1; border-radius: 50%; margin-right: 0.75rem; }
	h2 { font-size: 1rem; margin: 0; }
	.channelPreview p { font-size: 0.8rem; color: #666; margin: 0; white-space: nowrap; overflow-y: visible; overflow-x: clip; text-overflow: ellipsis; box-sizing: border-box; }
	.activeChannelPreview { background: rgba(53,53,53,255); }
	.channelPreview:hover { background: rgba(44,44,44,255); }
  
	.channelHeader {
	  display: flex; align-items: center; justify-content: space-between;
	  border-bottom: 3px solid rgba(53,53,53,255); padding: 1rem; background-color: rgba(36,38,38,255);
	}
	.headerLeft { display: flex; align-items: center; gap: .75rem; }
	.titleBlock p { font-size: 0.875rem; color: #aaa; margin: .15rem 0 0; }
  
	.messageList { flex: 1; overflow-y: scroll; padding: 1rem; background-image: url(src/images/whatsapp-bg.jpg); }
  
	.messageContainer { display: flex; flex-direction: column; margin: 0.5rem 0; overflow-y: scroll; max-height: 100%; scrollbar-width: none; -ms-overflow-style: none; }
	.messageContainer::-webkit-scrollbar { width: 0; height: 0; }
	.ownMessageContainer { align-items: end; }
  
	.message {
	  width: 100%; max-width: 400px; background: rgba(34,38,38,255);
	  overflow: hidden; border-radius: 1rem 1rem 1rem 0; min-width: 4rem; font-size: 1rem;
	}
	.message p { padding: 0.25rem 0.75rem; color: rgb(227, 226, 226); font-size: 1.2rem; }
	.ownMessage { border-radius: 1rem 1rem 0 1rem; background: rgba(19,77,54,255); text-align: right; }
  
	.messageImageContainer { display: grid; grid-template-columns: 1fr; gap: 0.15rem; padding: 2px; overflow: hidden; height: 300px; }
	.multipleImages { grid-template-columns: 50% 50%; }
	.message img { width: 100%; height: 100%; border-radius: 1rem; object-fit: cover; cursor: zoom-in; }
  
	.messageSignature { display: flex; gap: 0.5rem; font-size: small; color: rgb(143, 141, 141); }
	.messageBody { position: relative; padding-bottom: 0.3rem; color: #1e1e1e; }
	.edited-tag { position: absolute; bottom: 4px; right: 8px; color: rgb(156, 154, 154); font-size: 0.9rem; }
  
	.deletedMessage { color: #888; font-style: italic; }
  
	.messageComposer { display: flex; gap: 0.5rem; padding: 1rem; background-color: rgba(36,38,38,255); }
	.messageComposer input[type='text'] {
	  flex: 1; padding: 0.5rem 0.75rem; border-radius: 1rem;
	  border: 1px solid rgba(56,58,58,255); background-color: rgba(56,58,58,255); color: white;
	}
	.messageComposer button { background: none; border: none; cursor: pointer; }
	.messageComposer svg { --icon-color: gray; color: var(--icon-color); width: 1.5rem; aspect-ratio: 1; }
	.activeIcon svg { --icon-color: #005fff; }
  
	
	.modalOverlay {
	  position: fixed; inset: 0; background: rgba(0,0,0,0.5);
	  display: flex; align-items: center; justify-content: center; z-index: 1000;
	}
	.modalContent {
	  background-color: #1e1e1e; color: white; width: 600px; max-width: 92vw;
	  padding: 1rem; border-radius: 0.75rem;
	}
	.modalHeader { display: flex; align-items: center; justify-content: space-between; margin-bottom: .5rem; }
	.iconBtn { background: none; border: none; color: #bbb; cursor: pointer; font-size: 1.1rem; }
  
	.modalActions { margin-top: 1rem; display: flex; justify-content: flex-end; gap: 0.5rem; }
	textarea {
	  width: 100%; min-height: 100px; resize: vertical; padding: 0.5rem; background-color: #242626; color: white;
	}
  
	.btn { padding: .6rem .9rem; border-radius: .6rem; border: 0; background: #1baa61; color: white; cursor: pointer; }
	.btn:disabled { opacity: .6; cursor: not-allowed; }
	.btnGhost { padding: .6rem .9rem; border-radius: .6rem; border: 1px solid #444; background: transparent; color: white; cursor: pointer; }
  
	
	.field { margin: .5rem 0 1rem; }
	.label { display: block; margin-bottom: .4rem; color: #ccc; }
	.input { width: 100%; padding: .6rem .8rem; border-radius: .6rem; border: 1px solid #444; background: #242626; color: white; }
  
	.results { max-height: 320px; overflow: auto; border: 1px solid #333; border-radius: .6rem; padding: .4rem; background: #222; }
	.user-row { display: grid; grid-template-columns: auto 40px 1fr; align-items: center; gap: .6rem; padding: .4rem; border-radius: .5rem; }
	.user-row:hover { background: #2a2a2a; }
	.user-row img { width: 40px; height: 40px; border-radius: 50%; object-fit: cover; }
	.name { font-weight: 600; }
	.email { color: #aaa; font-size: .9rem; }
	.muted { color: #aaa; padding: .5rem; }
  
	.trashBtn {
	  margin-right: 0.5rem;
	  background: transparent;
	  border: none;
	  cursor: pointer;
	  opacity: 0.6;
	  padding: 0.25rem;
	  border-radius: 0.4rem;
	  color: #aaa;              /* icon color */
	}
	.trashBtn:hover,
	.channelRow:hover .trashBtn {
	  opacity: 1;
	  background: rgba(255,255,255,0.06);
	}
	.trashBtn svg { display: block; fill: currentColor; }
  
	.meHeader {
	  display: flex;
	  align-items: center;
	  gap: 0.6rem;
	  padding: 0.25rem 0.25rem 0;
	}
	.meHeader img {
	  width: 2.25rem;
	  height: 2.25rem;
	  border-radius: 50%;
	  object-fit: cover;
	}
	.meText { line-height: 1.1; }
	.meName { color: #fff; font-weight: 600; font-size: 0.95rem; }
  
	/* make the name take available space so the button aligns right */
	.meGrow { flex: 1; min-width: 0; }
  
	.logoutBtn {
	  padding: 0.35rem 0.6rem;
	  background-color: #e53935;
	  color: white;
	  border: none;
	  border-radius: 0.5rem;
	  cursor: pointer;
	  font-size: 0.8rem;
	}
	.logoutBtn:hover { background-color: #c62828; }
  
	.headerRow.underName {
	  margin-top: 0.35rem;
	}

	.messageList.emptyState {
		display: flex;
		align-items: center;
		justify-content: center;
		color: #bbb;
		text-shadow: 0 1px 2px rgba(0,0,0,0.35);
		font-size: 2rem;
	}
  </style>
  