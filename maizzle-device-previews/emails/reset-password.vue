<!-- Sent when someone asks to reset their password. The link expires, so say when. -->
<script setup lang="ts">
useHead({ title: 'Reset your password' })
const resetUrl = 'https://example.com/?reset=sample-token'
</script>

<template>
  <EmailFrame preheader="Your Example Co password reset link expires in 30 minutes">
    <Heading class="m-0 mb-4 text-2xl font-bold text-zinc-900 dark:text-white">
      Reset your password
    </Heading>
    <Text class="m-0 mb-6 text-base text-zinc-900 dark:text-zinc-100">
      Hi Alex, we received a request to reset the password for your Example Co account.
    </Text>
    <Button :href="resetUrl" class="rounded bg-blue-600 px-6 py-3 text-base font-bold text-white">
      Choose a new password
    </Button>
    <Text class="m-0 mt-6 text-base text-zinc-900 dark:text-zinc-100">
      This link expires in 30 minutes and can only be used once.
    </Text>
    <Text class="m-0 mt-4 text-sm text-zinc-600 dark:text-zinc-400">
      If the button doesn't work, copy this link into your browser:<br>
      <Link :href="resetUrl" class="text-blue-600 dark:text-blue-400">{{ resetUrl }}</Link>
    </Text>
    <Text class="m-0 mt-4 text-sm text-zinc-600 dark:text-zinc-400">
      If you didn't ask to reset your password, you can ignore this email. Your password won't change.
    </Text>
  </EmailFrame>
</template>
