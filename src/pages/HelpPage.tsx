import { Badge, Button, Card, Group, Paper, Progress, SimpleGrid, Stack, Text, ThemeIcon, Title } from "@mantine/core";
import { IconCircleCheck, IconPlayerPlay, IconRefresh, IconSparkles } from "@tabler/icons-react";

import { CHAPTERS } from "../tutorial/chapters";
import { useTutorial } from "../tutorial/Tutorial";
import { BASELINE_VERSION, compareVersions, newsVersions } from "../tutorial/versions";

/** Versión anterior a `v` entre las que tienen novedades (o la base), para enseñar solo lo de `v`. */
function previousOf(v: string, versions: string[]) {
  const older = versions.filter((x) => compareVersions(x, v) < 0);
  return older[0] ?? BASELINE_VERSION;
}

export default function HelpPage() {
  const { state, startAll, startChapter, startNews, startPending } = useTutorial();
  const done = new Set(state?.done ?? []);
  const seen = CHAPTERS.filter((c) => done.has(c.id)).length;
  const versions = newsVersions(CHAPTERS);

  return (
    <Stack gap="lg">
      <div>
        <Title order={2}>Ayuda</Title>
        <Text c="dimmed">Recorridos guiados por la aplicación: entero, por pantallas o solo lo nuevo.</Text>
      </div>

      <Card withBorder padding="xl" bg="indigo.0" data-tour="ayuda-completo">
        <Group justify="space-between" align="center" wrap="nowrap">
          <div style={{ flex: 1 }}>
            <Title order={3} mb={4}>
              Recorrido completo
            </Title>
            <Text mb="sm">
              Todas las pantallas, una detrás de otra ({CHAPTERS.length} apartados). Lo puedes parar cuando quieras.
            </Text>
            <Group gap="sm" maw={420}>
              <Progress value={(seen / CHAPTERS.length) * 100} style={{ flex: 1 }} size="lg" radius="xl" />
              <Text size="sm" c="dimmed">
                {seen} de {CHAPTERS.length} vistos
              </Text>
            </Group>
          </div>
          <Stack gap="xs">
            {seen > 0 && seen < CHAPTERS.length && (
              <Button size="lg" leftSection={<IconPlayerPlay size={20} />} onClick={startPending}>
                Seguir con lo que falta
              </Button>
            )}
            <Button
              size={seen > 0 && seen < CHAPTERS.length ? "md" : "lg"}
              variant={seen > 0 && seen < CHAPTERS.length ? "light" : "filled"}
              leftSection={<IconRefresh size={18} />}
              onClick={startAll}
            >
              Empezar desde el principio
            </Button>
          </Stack>
        </Group>
      </Card>

      {versions.length > 0 && (
        <div>
          <Title order={4} mb="xs">
            Novedades
          </Title>
          <Stack gap="xs">
            {versions.map((v) => {
              const items = CHAPTERS.flatMap((c) => c.steps.filter((s) => s.since === v).map((s) => ({ c, s })));
              const chapters = [...new Set(items.map((i) => i.c))];
              return (
                <Paper key={v} withBorder p="md" radius="md">
                  <Group justify="space-between" wrap="nowrap">
                    <Group gap="sm" wrap="nowrap">
                      <ThemeIcon variant="light" color="teal" radius="xl" size="lg">
                        <IconSparkles size={18} />
                      </ThemeIcon>
                      <div>
                        <Text fw={600}>Versión {v}</Text>
                        <Text size="sm" c="dimmed">
                          {chapters.map((c) => c.title).join(" · ")}
                        </Text>
                      </div>
                    </Group>
                    <Button variant="light" onClick={() => startNews(previousOf(v, versions))}>
                      Ver lo nuevo ({items.length} pasos)
                    </Button>
                  </Group>
                </Paper>
              );
            })}
          </Stack>
        </div>
      )}

      <div>
        <Title order={4} mb="xs">
          Por pantallas
        </Title>
        <SimpleGrid cols={{ base: 1, md: 2, xl: 3 }} data-tour="ayuda-apartados">
          {CHAPTERS.map((c) => {
            const isDone = done.has(c.id);
            return (
              <Paper key={c.id} withBorder p="md" radius="md">
                <Stack gap="xs" h="100%" justify="space-between">
                  <Group gap="sm" wrap="nowrap" align="flex-start">
                    <ThemeIcon variant="light" radius="md" size="lg">
                      <c.icon size={20} />
                    </ThemeIcon>
                    <div style={{ flex: 1 }}>
                      <Group gap={6}>
                        <Text fw={700}>{c.title}</Text>
                        {isDone && (
                          <Badge size="sm" variant="light" color="teal" leftSection={<IconCircleCheck size={12} />}>
                            Visto
                          </Badge>
                        )}
                      </Group>
                      <Text size="sm" c="dimmed">
                        {c.summary}
                      </Text>
                    </div>
                  </Group>
                  <Group justify="space-between">
                    <Text size="xs" c="dimmed">
                      {c.steps.length} pasos
                    </Text>
                    <Button
                      size="xs"
                      variant={isDone ? "default" : "light"}
                      leftSection={isDone ? <IconRefresh size={14} /> : <IconPlayerPlay size={14} />}
                      onClick={() => startChapter(c.id)}
                      disabled={c.steps.length === 0}
                    >
                      {isDone ? "Repetir" : "Ver"}
                    </Button>
                  </Group>
                </Stack>
              </Paper>
            );
          })}
        </SimpleGrid>
      </div>
    </Stack>
  );
}
