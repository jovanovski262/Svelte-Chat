<script>
  import { onMount } from 'svelte';
  import { goto } from '$app/navigation';
  import { auth } from '$lib/firebase';
  import { signOut } from 'firebase/auth';

  onMount(async () => {
    try {
      await signOut(auth);
    } catch {}
    sessionStorage.clear();
    goto('/login');
  });
</script>

<p style="color:white;padding:1rem">Signing you out…</p>
