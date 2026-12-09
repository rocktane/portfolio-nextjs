"use client";
import {
  SegmentedControl,
  SegmentedControlIndicator,
  SegmentedControlItem,
} from "@/components/ui/segmented-control";

type FilterOption = { value: string; label: string; count: number };

export default function CatalogFilters({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: FilterOption[];
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <SegmentedControl
      className="catalog-filters"
      aria-label={label}
      loop
      value={value}
      onValueChange={(next) => {
        if (next !== null) onChange(next);
      }}
    >
      <SegmentedControlIndicator className="catalog-filter-indicator" />
      {options.map((option) => (
        <SegmentedControlItem key={option.value} value={option.value}>
          <span className="catalog-filter-label" data-text={option.label}>
            {option.label}
          </span>
          <span className="catalog-filter-count" data-text={option.count}>
            {option.count}
          </span>
        </SegmentedControlItem>
      ))}
    </SegmentedControl>
  );
}
