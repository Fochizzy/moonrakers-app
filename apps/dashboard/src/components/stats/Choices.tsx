import styles from "./StrategyCharts.module.css";

export function Choices<T extends string>({label,items,value,onSelect}:{
  label:string;items:readonly {key:T;label:string}[];value:T;onSelect:(key:T)=>void;
}) {
  return <div className={styles.choices} role="group" aria-label={label}>{items.map(item=>
    <button key={item.key} type="button" aria-pressed={value===item.key} onClick={()=>onSelect(item.key)}>{item.label}</button>)}</div>;
}
