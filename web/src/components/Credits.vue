<script setup lang="ts">
/** Where the code lives, and the project this one grew out of. */
const SOURCE = 'https://github.com/brah4729/card-kaboo-kobul-rust-vue-rewrite';
const ORIGINAL = 'https://github.com/Evan52436/card-kaboo-kobul';
</script>

<template>
  <!-- A new tab, so a half-typed name is not lost. -->
  <footer class="kb-credits">
    <a class="kb-credits__link" :href="SOURCE" target="_blank" rel="noopener">Source on GitHub</a>
    <p class="kb-credits__line">
      Inspired by
      <a class="kb-credits__link" :href="ORIGINAL" target="_blank" rel="noopener">card-kaboo-kobul by Evan52436</a>
    </p>
  </footer>
</template>
