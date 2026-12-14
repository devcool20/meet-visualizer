import { Children, isValidElement, useState, type ReactNode } from "react";
import * as Select from "@radix-ui/react-select";
import { Check, ChevronDown } from "lucide-react";

type Props = {
  children: ReactNode;
  value?: string;
  onValueChange: (value: string) => void;
  disabled?: boolean;
  id?: string;
  className?: string;
  "aria-label"?: string;
};

export function Choice({children, value, onValueChange, disabled, ...props}: Props) {
  const [container, setContainer] = useState<HTMLDialogElement | null>(null);
  const items = Children.toArray(children).flatMap(child =>
    isValidElement<{value?: string; children: ReactNode}>(child)
      ? [{value:child.props.value ?? "", label:child.props.children}] : []);
  const current = items.find(item => item.value === value) ?? items[0];
  // Prefix every key so the public/no-vault option can have an empty value.
  return <Select.Root value={current ? ":" + current.value : ""}
    onValueChange={key => onValueChange(key.slice(1))} disabled={disabled || !current}>
    <Select.Trigger {...props} ref={node => { if (node) setContainer(node.closest("dialog")); }} className={"choice " + (props.className ?? "")}>
      <span>{current?.label ?? "No options"}</span><Select.Icon asChild><ChevronDown size={16}/></Select.Icon>
    </Select.Trigger>
    <Select.Portal container={container}>
      <Select.Content className="choice-list" position="popper" sideOffset={5} collisionPadding={10}>
        <Select.Viewport>
          {items.map(({value:key,label}) => <Select.Item className="choice-row" key={key} value={":" + key}>
            <Select.ItemText>{label}</Select.ItemText>
            <Select.ItemIndicator><Check size={16}/></Select.ItemIndicator>
          </Select.Item>)}
        </Select.Viewport>
      </Select.Content>
    </Select.Portal>
  </Select.Root>;
}
