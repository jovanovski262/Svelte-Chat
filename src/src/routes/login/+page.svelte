<script lang="ts">
  import { goto } from '$app/navigation';
  import { onMount } from 'svelte';
  import { auth } from '$lib/firebase';
  import {
    signInWithEmailAndPassword,
    createUserWithEmailAndPassword,
    sendPasswordResetEmail,
    onAuthStateChanged
  } from 'firebase/auth';

  let email = '';
  let password = '';
  let mode: 'signIn' | 'signUp' = 'signIn';
  let error = '';
  let loading = false;

  async function handleSubmit() {
    error = '';
    loading = true;
    try {
      const cred = mode === 'signIn'
        ? await signInWithEmailAndPassword(auth, email, password)
        : await createUserWithEmailAndPassword(auth, email, password);

      const user = cred.user;
      const tokenId = await user.getIdToken();
      const name = user.displayName ?? (user.email?.split('@')[0] ?? 'User');
      const image = `https://getstream.io/random_png/?name=${encodeURIComponent(name)}`;

      const res = await fetch('/api/stream/token', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ userId: user.uid, name, image })
      });

      if (!res.ok) {
        const details = await res.text().catch(() => '');
        throw new Error(`Could not get chat token: ${res.status} ${details}`);
      }
      const { token } = await res.json();

      sessionStorage.setItem('userId', user.uid);
      sessionStorage.setItem('userName', name);
      sessionStorage.setItem('userToken', token);
      if (user.email) sessionStorage.setItem('userEmail', user.email);
      sessionStorage.setItem('userTokenId', tokenId);

      email = '';
      password = '';
      goto('/chat');
    } catch (e: any) {
      error = e?.message ?? 'Authentication failed';
    } finally {
      loading = false;
    }
  }



  onMount(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      const hasToken = sessionStorage.getItem('userToken');
      const bypass = new URLSearchParams(window.location.search).has('force'); // /login?force=1
      if (user && hasToken && !bypass) goto('/chat');
    });
    return () => unsub();
  });
</script>

<main class="login-container">
  <form on:submit|preventDefault={handleSubmit} class="login-form">
    <h1 class="login-title">Welcome Back 👋</h1>

    <label class="username" for="email">Email</label>
    <input
      id="email"
      type="email"
      bind:value={email}
      placeholder="e.g. you@example.com"
      class="input-field"
      required
    />

    <label class="username" for="password">Password</label>
    <input
      id="password"
      type="password"
      bind:value={password}
      class="input-field"
      required
    />

    {#if error}
      <p class="error-text" aria-live="assertive">{error}</p>
    {/if}

    <button type="submit" class="login-button" disabled={loading}>
      {loading ? 'Loading…' : (mode === 'signIn' ? 'Login' : 'Create account')}
    </button>

    <p class="meta-row">
      {#if mode === 'signIn'}
        Don’t have an account?
        <button type="button" class="link" on:click={() => (mode = 'signUp')}>Sign Up</button>
      {:else}
        Already have an account?
        <button type="button" class="link" on:click={() => (mode = 'signIn')}>Sign In</button>
      {/if}
    </p>

    
  </form>
</main>

<style>
  main {
    background: rgba(30,30,30,255);
    margin: 0;
    min-height: 100vh;
    display: grid;
    place-items: center;
  }

  .username { color: white; }

  .login-container { width: 100%; padding: 1rem; }

  .login-form {
    background: #134d36;
    padding: 2rem;
    border-radius: 1rem;
    width: 100%;
    max-width: 400px;
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.08);
    display: flex;
    flex-direction: column;
    gap: 1rem;
  }

  .login-title {
    font-size: 1.75rem;
    font-weight: bold;
    margin-bottom: 0.5rem;
    text-align: center;
    color: white;
  }

  .input-field {
    padding: 0.75rem 1rem;
    border: 1px solid #ccc;
    border-radius: 0.75rem;
    font-size: 1rem;
    transition: border-color 0.2s;
    background-color: rgba(56,59,59,255);
    color: white;
  }
  .input-field:focus { outline: none; border-color: #005fff; }

  .login-button {
    padding: 0.75rem;
    background-color: #1baa61;
    color: white;
    border: none;
    border-radius: 0.75rem;
    font-size: 1rem;
    cursor: pointer;
    transition: background-color 0.2s;
  }
  .login-button:hover { background-color: #0fa356; }

  .error-text {
    color: #ffb4b4;
    font-size: 0.95rem;
    margin-top: -0.25rem;
  }

  .meta-row { color: #eee; font-size: 0.95rem; }
  .link {
    background: none;
    border: none;
    padding: 0;
    color: #9ad0ff;
    cursor: pointer;
    text-decoration: underline;
    font: inherit;
  }

  @media (max-width: 500px) { .login-form { padding: 1.5rem; } }
</style>
