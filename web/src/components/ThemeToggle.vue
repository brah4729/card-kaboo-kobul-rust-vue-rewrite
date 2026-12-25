<script setup lang="ts">
/** Dark page and menus, on or off. The cards look the same either way. */
import { dark, setDark } from '@/lib/theme';
</script>

<template>
  <button
    type="button"
    class="kb-btn kb-btn--small"
    aria-label="Dark mode"
    title="Dark mode"
    :aria-pressed="dark"
    @click="setDark(!dark)"
  >
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      <circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" stroke-width="2" />
      <path d="M8 2a6 6 0 0 1 0 12z" fill="currentColor" />
    </svg>
  </button>
</template>
