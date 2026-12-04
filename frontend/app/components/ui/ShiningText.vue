<script setup lang="ts">
interface Props {
  text: string
  as?: string
  duration?: number
  shineColor?: string
  baseColor?: string
}

withDefaults(defineProps<Props>(), {
  as: 'span',
  duration: 4200,
  shineColor: '#FFFFFF',
  baseColor: 'color-mix(in srgb, currentColor 70%, transparent)',
})
</script>

<template>
  <component
    :is="as"
    class="shining-text"
    :style="{
      '--shining-text-duration': `${duration}ms`,
      '--shining-text-shine': shineColor,
      '--shining-text-base': baseColor,
    }"
  >
    {{ text }}
  </component>
</template>

<style scoped>
.shining-text {
  display: inline-block;
  padding-block: 0.1em;
  margin-block: -0.1em;
  background-color: var(--shining-text-base, color-mix(in srgb, currentColor 70%, transparent));
  background-image: linear-gradient(
    110deg,
    transparent 32%,
    var(--shining-text-shine, #ffffff) 50%,
    transparent 68%
  );
  background-repeat: no-repeat;
  background-size: 200% 100%;
  background-position: 200% 0;
  background-clip: text;
  -webkit-background-clip: text;
  -webkit-text-fill-color: transparent;
  animation: shining-text-sweep var(--shining-text-duration, 4200ms) linear infinite;
}

@keyframes shining-text-sweep {
  0% {
    background-position: 200% 0;
  }

  70%,
  100% {
    background-position: -200% 0;
  }
}

.shining-text:dir(rtl) {
  background-image: linear-gradient(
    70deg,
    transparent 32%,
    var(--shining-text-shine, #ffffff) 50%,
    transparent 68%
  );
  animation-name: shining-text-sweep-rtl;
}

@keyframes shining-text-sweep-rtl {
  0% {
    background-position: -200% 0;
  }

  70%,
  100% {
    background-position: 200% 0;
  }
}

@supports not (background-clip: text) {
  .shining-text {
    background-image: none;
    -webkit-text-fill-color: currentColor;
  }
}

@media (prefers-reduced-motion: reduce) {
  .shining-text {
    animation: none;
    background-image: none;
    -webkit-text-fill-color: currentColor;
  }
}
</style>
