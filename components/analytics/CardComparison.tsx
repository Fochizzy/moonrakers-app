import React from "react";
import {Image,Modal,Pressable,ScrollView,StyleSheet,View} from "react-native";
import {cardComparisonMethod,flightCardThumbnail,type CardComparison as Comparison,type ComparisonRow} from "@moonrakers/analytics-contract";
import ActionButton from "@/components/ui/ActionButton";
import Text from "@/components/ui/Text";
import {colors} from "@/theme/colors";

function Rows({title,rows,names}:{title:string;rows:ComparisonRow[];names:[string,string]}) {
  return <View style={styles.section}>
    <Text variant="sectionTitle" accessibilityRole="header">{title}</Text>
    {rows.map(row=><View key={row.label} style={styles.row}>
      <Text variant="caption" style={styles.label}>{row.label}</Text>
      <View style={styles.pair}>{([0,1] as const).map(i=><View key={i} style={[styles.value,row.better===i && styles.better]}>
        <Text variant="button" style={[styles.center,row.better===i && styles.betterText]}
          accessibilityLabel={names[i]+", "+row.label+": "+row.values[i]+(row.better===i?", stronger":"")}>{row.values[i]}</Text></View>)}</View>
    </View>)}
  </View>;
}

/** Two cards side by side: everyone's results first, then the player's own. */
export default function CardComparison({comparison,filters,yoursNote,onClose,onChange}:{
  comparison:Comparison;filters:string;
  /** Why the player's own results cannot be shown, if they cannot. */
  yoursNote?:string|null;
  onClose:()=>void;onChange:(id:string)=>void;
}) {
  const {cards}=comparison,names:[string,string]=[cards[0].name,cards[1].name];
  return <Modal visible transparent animationType="fade" onRequestClose={onClose}>
    <View style={styles.backdrop}>
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessible={false} aria-hidden tabIndex={-1}/>
      <View style={styles.panel} role="dialog" aria-label={names.join(" compared with ")} accessibilityViewIsModal>
        <View style={styles.head}><Text variant="title" accessibilityRole="header">Compare cards</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Close comparison" onPress={onClose} style={styles.close}><Text variant="title">×</Text></Pressable></View>
        <ScrollView contentContainerStyle={styles.body}>
          <View style={styles.pair}>{cards.map(card=><View key={card.id} style={styles.card}>
            <Image source={{uri:flightCardThumbnail(card.art)}} accessibilityLabel={card.name} resizeMode="contain" style={styles.image}/>
            <Text variant="button" style={styles.center}>{card.name}</Text>
            <Text variant="caption" style={styles.center}>{card.ability}</Text>
            <ActionButton title="Change card" accessibilityLabel={"Replace "+card.name} variant="ghost" onPress={()=>onChange(card.id)}/>
          </View>)}</View>
          <Text variant="caption" style={styles.center}>{filters}</Text>
          {comparison.scopes.map(scope=>{
            const note=scope.scope==="yours" ? yoursNote || (scope.recorded ? null : "You have no recorded games with either card yet. These grades come from the card text and the simulator.") : null;
            return <View key={scope.scope} style={styles.scope}>
              {scope.scope==="yours" && yoursNote ? <Text variant="sectionTitle" accessibilityRole="header">{scope.label}</Text> : <Rows title={scope.label} rows={scope.rows} names={names}/>}
              {note && <Text variant="caption">{note}</Text>}</View>;
          })}
          <View style={styles.scope}><Rows title="Card facts" rows={comparison.about} names={names}/></View>
          <Text variant="caption">{cardComparisonMethod}</Text>
        </ScrollView>
      </View>
    </View>
  </Modal>;
}
const styles=StyleSheet.create({
  backdrop:{flex:1,justifyContent:"center",alignItems:"center",padding:12,backgroundColor:colors.surface.scrim},
  panel:{width:"100%",maxWidth:720,maxHeight:"94%",borderRadius:14,borderWidth:1,borderColor:colors.border.strong,backgroundColor:colors.background.primary,overflow:"hidden"},
  head:{flexDirection:"row",alignItems:"center",justifyContent:"space-between",paddingLeft:16,borderBottomWidth:1,borderColor:colors.border.subtle},
  close:{width:48,height:48,alignItems:"center",justifyContent:"center"},
  body:{padding:14,gap:14},pair:{flexDirection:"row",gap:10},card:{flex:1,minWidth:0,gap:6,alignItems:"center"},image:{width:"100%",height:190},
  center:{textAlign:"center"},scope:{gap:8,padding:12,borderRadius:10,backgroundColor:colors.surface.card},section:{gap:8},
  row:{gap:3},label:{textAlign:"center"},value:{flex:1,minWidth:0,justifyContent:"center",borderRadius:7,paddingHorizontal:6,paddingVertical:5,backgroundColor:colors.surface.tile},
  better:{backgroundColor:colors.accent.signalSoft},betterText:{color:colors.accent.signal},
});
