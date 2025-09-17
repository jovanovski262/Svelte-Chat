<script>
  import { onMount } from 'svelte';
  import { goto } from '$app/navigation';

  onMount(() => {
    const hasToken = typeof sessionStorage !== 'undefined' && sessionStorage.getItem('userToken');
    goto(hasToken ? '/chat' : '/login');
  });
</script>
