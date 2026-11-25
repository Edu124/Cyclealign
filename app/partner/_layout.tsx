import { Stack } from 'expo-router';
import { palette } from '@/theme';

export default function PartnerLayout() {
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        animation: 'slide_from_right',
        contentStyle: { backgroundColor: palette.bg },
      }}
    />
  );
}
