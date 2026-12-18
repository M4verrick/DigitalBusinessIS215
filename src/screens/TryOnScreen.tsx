// iOS and Android: the hair model runs only in a browser, so this screen hands over to the
// web app at EXPO_PUBLIC_WEB_URL. The Style tab hides the preview when that is not set.
import { Linking, StyleSheet, Text } from 'react-native';
import { space } from '../theme';
import { Arch, Button, Screen, text } from '../ui';

const WEB_URL = process.env.EXPO_PUBLIC_WEB_URL;

export default function TryOnScreen() {
  return (
    <Screen kicker="Colour preview" title="Try a colour">
      <Arch tone="plain" style={styles.frame}>
        <Text style={[text.body, styles.center]}>The colour preview opens in your browser. Sign in there with the same account, and your photo stays on this phone.</Text>
        {WEB_URL ? <Button label="Open in browser" onPress={() => Linking.openURL(WEB_URL)} /> : null}
      </Arch>
    </Screen>
  );
}

const styles = StyleSheet.create({
  frame: { minHeight: 320, padding: space.xl, paddingTop: space.xxl * 2, gap: space.lg, alignItems: 'center' },
  center: { textAlign: 'center' },
});
