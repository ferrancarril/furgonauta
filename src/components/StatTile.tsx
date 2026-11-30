import { Card, Text } from "@mantine/core";

/** Tarjeta con una cifra destacada. */
export default function StatTile({
  label,
  value,
  hint,
  size = "md",
}: {
  label: string;
  value: string;
  hint?: string;
  size?: "md" | "lg";
}) {
  return (
    <Card withBorder padding={size === "lg" ? "lg" : "md"}>
      <Text size="sm" c="dimmed">
        {label}
      </Text>
      <Text fz={size === "lg" ? 30 : 24} fw={650} mt={2}>
        {value}
      </Text>
      {hint && (
        <Text size="xs" c="dimmed" mt={2}>
          {hint}
        </Text>
      )}
    </Card>
  );
}
