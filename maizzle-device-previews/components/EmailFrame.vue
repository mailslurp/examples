<!-- The frame every Example Co email shares: wordmark, white card and footer, with dark-mode colours. -->
<script setup lang="ts">
defineProps<{ preheader: string }>()
</script>

<template>
  <Layout class="bg-zinc-100 dark:bg-zinc-950">
    <Preheader>{{ preheader }}</Preheader>
    <Container class="max-w-xl px-3 py-6">
      <Section class="bg-white p-8 dark:bg-zinc-800">
        <Text class="m-0 mb-6 text-lg font-bold text-zinc-900 dark:text-zinc-100">Example Co</Text>
        <slot />
        <Hr class="my-8 border-zinc-200 dark:border-zinc-700" />
        <Text class="m-0 text-xs text-zinc-500 dark:text-zinc-400">
          Example Co, 100 Market Street, San Francisco, CA 94105
        </Text>
      </Section>
    </Container>
  </Layout>
</template>
