import type { ComponentType } from "react";
import { ArrowRight, Mail } from "lucide-react";

import { Badge } from "@/registry/studioblr/ui/badge";
import { Button } from "@/registry/studioblr/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/registry/studioblr/ui/card";
import { Input } from "@/registry/studioblr/ui/input";

const swatches = [
  "background",
  "foreground",
  "primary",
  "secondary",
  "muted",
  "accent",
  "destructive",
  "border",
];

function ThemePreview() {
  return (
    <div className="grid w-full grid-cols-4 gap-3 sm:grid-cols-8">
      {swatches.map((name) => (
        <div key={name} className="flex flex-col gap-1.5">
          <div
            className="aspect-square rounded-md border"
            style={{ background: `var(--${name})` }}
          />
          <span className="truncate text-xs text-muted-foreground">{name}</span>
        </div>
      ))}
    </div>
  );
}

function ButtonPreview() {
  return (
    <div className="flex flex-wrap items-center justify-center gap-3">
      <Button>Primary</Button>
      <Button variant="secondary">Secondary</Button>
      <Button variant="outline">Outline</Button>
      <Button variant="ghost">Ghost</Button>
      <Button variant="destructive">Destructive</Button>
      <Button variant="link">Link</Button>
      <Button size="icon" variant="outline" aria-label="Email">
        <Mail />
      </Button>
    </div>
  );
}

function BadgePreview() {
  return (
    <div className="flex flex-wrap items-center justify-center gap-3">
      <Badge>Default</Badge>
      <Badge variant="secondary">Secondary</Badge>
      <Badge variant="outline">Outline</Badge>
      <Badge variant="destructive">Destructive</Badge>
    </div>
  );
}

function CardPreview() {
  return (
    <Card className="w-full max-w-sm">
      <CardHeader>
        <CardTitle>New project</CardTitle>
        <CardDescription>Websites, apps and dashboards, built in Bangalore.</CardDescription>
      </CardHeader>
      <CardContent className="text-sm">
        Tell us what you are building and we will get back within a day.
      </CardContent>
      <CardFooter className="justify-end gap-2">
        <Button variant="ghost">Later</Button>
        <Button>
          Start <ArrowRight />
        </Button>
      </CardFooter>
    </Card>
  );
}

function InputPreview() {
  return (
    <div className="flex w-full max-w-sm flex-col gap-2">
      <label htmlFor="preview-email" className="text-sm font-medium">
        Email
      </label>
      <div className="flex gap-2">
        <Input id="preview-email" type="email" placeholder="you@studioblr.com" />
        <Button>Subscribe</Button>
      </div>
    </div>
  );
}

export const previews: Record<string, ComponentType> = {
  theme: ThemePreview,
  button: ButtonPreview,
  badge: BadgePreview,
  card: CardPreview,
  input: InputPreview,
};
