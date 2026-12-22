import { StatusBar } from 'expo-status-bar';
import { SafeAreaView, StyleSheet, Text, View, Pressable, ScrollView } from 'react-native';

const API_BASE = process.env.EXPO_PUBLIC_API_BASE || 'http://localhost:8000/api/v1';

export default function App() {
  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar style="light" />
      <ScrollView contentContainerStyle={styles.container}>
        <View style={styles.header}>
          <View style={styles.logo}><Text style={styles.logoText}>C</Text></View>
          <Text style={styles.title}>CampusPass</Text>
          <Text style={styles.tagline}>Your Campus Food. Your Choice.</Text>
        </View>
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Mobile app starter</Text>
          <Text style={styles.body}>This Expo scaffold connects to the same CampusPass API as the web app.</Text>
          <Text style={styles.meta}>API: {API_BASE}</Text>
        </View>
        <View style={styles.grid}>
          {['Discover Vendors','SmartQueue Orders','FoodVoice','MenuVote','GroupBite','Notifications'].map((x)=>(
            <View key={x} style={styles.tile}><Text style={styles.tileText}>{x}</Text></View>
          ))}
        </View>
        <Pressable style={styles.button}><Text style={styles.buttonText}>Open web app for full demo</Text></Pressable>
        <Text style={styles.footer}>Use the web portal for the full MVP flows while mobile screens are expanded to parity.</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe:{ flex:1, backgroundColor:'#0F0A1A' },
  container:{ padding:24 },
  header:{ alignItems:'center', marginTop:24, marginBottom:24 },
  logo:{ width:64, height:64, borderRadius:18, backgroundColor:'#711DEB', alignItems:'center', justifyContent:'center' },
  logoText:{ color:'#fff', fontSize:30, fontWeight:'700' },
  title:{ color:'#fff', fontSize:32, fontWeight:'700', marginTop:14 },
  tagline:{ color:'#C9B7F3', marginTop:6, fontSize:14 },
  card:{ backgroundColor:'#181124', borderRadius:16, padding:18, borderWidth:1, borderColor:'#2A1D42' },
  cardTitle:{ color:'#fff', fontSize:18, fontWeight:'600', marginBottom:8 },
  body:{ color:'#D7CCE9', lineHeight:20 },
  meta:{ color:'#A65CFA', marginTop:10, fontSize:12 },
  grid:{ flexDirection:'row', flexWrap:'wrap', gap:10, marginTop:18 },
  tile:{ width:'48%', backgroundColor:'#fff', borderRadius:14, padding:14 },
  tileText:{ color:'#1A102A', fontWeight:'600' },
  button:{ marginTop:20, backgroundColor:'#711DEB', padding:14, borderRadius:12, alignItems:'center' },
  buttonText:{ color:'#fff', fontWeight:'600' },
  footer:{ color:'#9E93B3', marginTop:16, fontSize:12, lineHeight:18 }
});
