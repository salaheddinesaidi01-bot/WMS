import { Construction } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "./page-header";

interface PhasePlaceholderProps {
  title: string;
  description: string;
  phase: string;
  plannedFeatures: string[];
}

export function PhasePlaceholder({
  title,
  description,
  phase,
  plannedFeatures,
}: PhasePlaceholderProps) {
  return (
    <div className="flex min-h-full flex-col">
      <PageHeader title={title} description={description} />
      <div className="flex-1 p-6">
        <Card className="max-w-2xl">
          <CardContent className="p-6">
            <div className="mb-4 flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-secondary text-primary">
                <Construction className="h-5 w-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-base font-semibold">
                    Module prêt pour la suite
                  </h2>
                  <Badge variant="secondary">{phase}</Badge>
                </div>
                <p className="text-sm text-muted-foreground">
                  Ce module sera implémenté lors de la {phase.toLowerCase()}.
                </p>
              </div>
            </div>
            <ul className="space-y-1.5 border-t pt-4 text-sm text-muted-foreground">
              {plannedFeatures.map((feature) => (
                <li key={feature} className="flex items-start gap-2">
                  <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-primary/60" />
                  <span>{feature}</span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
