<!-- Sent after sign-up. The link confirms the address and finishes creating the account. -->
<script setup lang="ts">
useHead({ title: 'Confirm your email address' })
const confirmUrl = 'https://example.com/?confirm=sample-token'
</script>

<template>
  <EmailFrame preheader="Confirm your address to finish creating your Example Co account">
    <Heading class="m-0 mb-4 text-2xl font-bold text-zinc-900 dark:text-white">
      Confirm your email address
    </Heading>
    <Text class="m-0 mb-6 text-base text-zinc-900 dark:text-zinc-100">
      Hi Alex, thanks for signing up to Example Co. Confirm your address to finish creating your account.
    </Text>
    <Button :href="confirmUrl" class="rounded bg-blue-600 px-6 py-3 text-base font-bold text-white">
      Confirm email address
    </Button>
    <Text class="m-0 mt-6 text-sm text-zinc-600 dark:text-zinc-400">
      If the button doesn't work, copy this link into your browser:<br>
      <Link :href="confirmUrl" class="text-blue-600 dark:text-blue-400">{{ confirmUrl }}</Link>
    </Text>
    <Text class="m-0 mt-4 text-sm text-zinc-600 dark:text-zinc-400">
      You received this email because this address was used to sign up at Example Co. If that wasn't you, you can ignore it.
    </Text>
  </EmailFrame>
</template>
