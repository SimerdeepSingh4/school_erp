import { Select } from "@base-ui/react/select";
import { Check, ChevronDown } from "lucide-react";

export default function StaffRolesSelect({
  roles,
  value,
  onValueChange,
  inputStyle,
}) {
  return (
    <div className="grid gap-1.5 text-sm font-semibold">
      <Select.Root
        multiple
        name="roles"
        items={roles}
        value={value}
        onValueChange={onValueChange}
      >
        <Select.Label>Roles</Select.Label>
        <Select.Trigger
          className={`${inputStyle} flex cursor-pointer items-center justify-between gap-2 text-left font-normal shadow-xs transition-colors hover:border-primary/55`}
        >
          <Select.Value className="truncate" placeholder="Select roles" />
          <Select.Icon className="shrink-0 text-muted-foreground">
            <ChevronDown size={16} aria-hidden="true" />
          </Select.Icon>
        </Select.Trigger>
        <Select.Portal>
          <Select.Positioner
            align="start"
            alignItemWithTrigger={false}
            sideOffset={4}
            className="z-50 w-[var(--anchor-width)] max-w-[var(--available-width)]"
          >
            <Select.Popup className="max-h-[var(--available-height)] overflow-y-auto rounded-lg border border-border bg-card p-1 text-card-foreground shadow-(--shadow-overlay)">
              <Select.List>
                {roles.map(({ value, label }) => (
                  <Select.Item
                    key={value}
                    value={value}
                    className="flex min-h-10 cursor-pointer items-center justify-between gap-2 rounded-md px-3 text-sm outline-none data-highlighted:bg-accent data-selected:font-semibold"
                  >
                    <Select.ItemText>{label}</Select.ItemText>
                    <Select.ItemIndicator className="text-primary">
                      <Check size={16} aria-hidden="true" />
                    </Select.ItemIndicator>
                  </Select.Item>
                ))}
              </Select.List>
            </Select.Popup>
          </Select.Positioner>
        </Select.Portal>
      </Select.Root>
    </div>
  );
}
