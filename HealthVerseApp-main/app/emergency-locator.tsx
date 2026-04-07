// screens/EmergencyAssistanceScreen.tsx - COMPLETE CRASH-FREE VERSION
import { FontAwesome5 } from '@expo/vector-icons';
import axios from 'axios';
import * as Location from 'expo-location';
import { useLocalSearchParams } from 'expo-router';
import { doc, getDoc } from 'firebase/firestore';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
    ActivityIndicator,
    Alert,
    BackHandler,
    FlatList,
    Linking,
    Modal,
    Platform,
    ScrollView,
    StatusBar,
    StyleSheet,
    Text,
    TextInput,
    TouchableOpacity,
    View,
} from 'react-native';
import { auth, firestore } from '../firebaseConfig';

// Emergency conditions
interface EmergencyCondition {
  id: string;
  name: string;
  icon: string;
  color: string;
  specialization: string;
  ambulanceNumber: string;
}

interface Hospital {
  id: string;
  name: string;
  address: string;
  phone: string | null;
  website: string | null;
  latitude: number;
  longitude: number;
  distance: number;
  specialization: string;
  emergency: string;
  operator: string;
  beds: string | null;
  wheelchair: string;
  relevanceScore: number;
  isSpecialized: boolean;
}

interface UserLocation {
  latitude: number;
  longitude: number;
}

const EMERGENCY_CONDITIONS: EmergencyCondition[] = [
  {
    id: 'chest_pain',
    name: 'Chest Pain',
    icon: 'heart',
    color: '#ef4444',
    specialization: 'Cardiology',
    ambulanceNumber: '108',
  },
  {
    id: 'fracture',
    name: 'Fracture/Bone Injury',
    icon: 'bone',
    color: '#f97316',
    specialization: 'Orthopedic',
    ambulanceNumber: '108',
  },
  {
    id: 'stroke',
    name: 'Stroke Symptoms',
    icon: 'brain',
    color: '#8b5cf6',
    specialization: 'Neurology',
    ambulanceNumber: '108',
  },
  {
    id: 'breathing',
    name: 'Breathing Difficulty',
    icon: 'lungs',
    color: '#06b6d4',
    specialization: 'Pulmonology',
    ambulanceNumber: '108',
  },
  {
    id: 'bleeding',
    name: 'Severe Bleeding',
    icon: 'tint',
    color: '#dc2626',
    specialization: 'Emergency Medicine',
    ambulanceNumber: '108',
  },
  {
    id: 'accident',
    name: 'Road Accident',
    icon: 'car-crash',
    color: '#991b1b',
    specialization: 'Trauma Surgery',
    ambulanceNumber: '108',
  },
  {
    id: 'general_physician',
    name: 'General Physician',
    icon: 'user-md',
    color: '#10b981',
    specialization: 'General Medicine',
    ambulanceNumber: '108',
  },
  {
    id: 'dermatologist',
    name: 'Dermatologist',
    icon: 'allergies',
    color: '#d97706',
    specialization: 'Dermatology',
    ambulanceNumber: '108',
  },
];

export default function EmergencyAssistanceScreen() {
  // ✅ SAFE STATE INITIALIZATION
  const [userLocation, setUserLocation] = useState<UserLocation | null>(null);
  const [selectedCondition, setSelectedCondition] = useState<EmergencyCondition | null>(null);
  const [nearbyHospitals, setNearbyHospitals] = useState<Hospital[]>([]);
  const [selectedHospital, setSelectedHospital] = useState<Hospital | null>(null);
  const [loading, setLoading] = useState(false);
  const [mapLoading, setMapLoading] = useState(true);
  const [showResults, setShowResults] = useState(false);
  const [showLocationModal, setShowLocationModal] = useState(false);
  const [manualLocationText, setManualLocationText] = useState('');
  const [locationMode, setLocationMode] = useState('auto');
  const [hasLocationPermission, setHasLocationPermission] = useState(false);
  const [medicalProfile, setMedicalProfile] = useState<{ allergies: string; history: string; bloodGroup: string } | null>(null);

  
  const params = useLocalSearchParams();
  const { search } = params;

  // ✅ SAFE REFS
  const mountedRef = useRef(true);
  const locationSubscription = useRef<{ remove: () => void } | null>(null);

  // ✅ SAFE EFFECTS WITH CLEANUP
  useEffect(() => {
    try {
      getCurrentLocation();
      fetchMedicalProfile();
      
      const backHandler = BackHandler.addEventListener('hardwareBackPress', () => {
        if (showResults) {
          setShowResults(false);
          return true;
        }
        return false;
      });

      return () => {
        mountedRef.current = false;
        backHandler.remove();
        if (locationSubscription.current && typeof locationSubscription.current.remove === 'function') {
          locationSubscription.current.remove();
        }
      };
    } catch (error) {
      console.error('Error in useEffect:', error);
    }
  }, []);

  // ✅ AUTO-SEARCH EFFECT
  useEffect(() => {
    if (userLocation && search && !loading && !selectedCondition && mountedRef.current) {
        const searchTerm = (search as string).toLowerCase();
        console.log("Auto-searching for:", searchTerm);
        
        // Find matching condition
        const match = EMERGENCY_CONDITIONS.find(c => 
           c.specialization.toLowerCase().includes(searchTerm) || 
           c.name.toLowerCase().includes(searchTerm) ||
           (searchTerm.includes('cardiologist') && c.id === 'chest_pain') ||
           (searchTerm.includes('orthopedist') && c.id === 'fracture') ||
           (searchTerm.includes('neurologist') && c.id === 'stroke') ||
           (searchTerm.includes('pulmonologist') && c.id === 'breathing') ||
           (searchTerm.includes('dermatologist') && c.id === 'dermatologist') ||
           (searchTerm.includes('physician') && c.id === 'general_physician')
        );
        
        if (match) {
           findNearbyHospitals(match);
        }
    }
  }, [userLocation, search]);

  const fetchMedicalProfile = async () => {
    try {
        const user = auth.currentUser;
        if (user) {
            const docRef = await getDoc(doc(firestore, 'users', user.uid));
            if (docRef.exists()) {
                const data = docRef.data();
                if (mountedRef.current) {
                    setMedicalProfile({
                        allergies: data.allergies || 'None',
                        history: data.medicalHistory || 'None',
                        bloodGroup: data.bloodGroup || 'Unknown',
                    });
                }
            }
        }
    } catch (error) {
        console.error("Error fetching profile:", error);
    }
  };

  // ✅ SAFE LOCATION FUNCTIONS
  const getCurrentLocation = useCallback(async () => {
    if (!mountedRef.current) return;
    
    try {
      setMapLoading(true);
      
      // Request permission
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        setHasLocationPermission(false);
        Alert.alert(
          'Location Permission Required', 
          'Please enable location services or enter location manually',
          [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Enter Manually', onPress: () => setShowLocationModal(true) }
          ]
        );
        setMapLoading(false);
        return;
      }

      setHasLocationPermission(true);

      // Get current location with timeout
      const location: any = await Promise.race([
        Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Balanced,
        }),
        new Promise((_, reject) => 
          setTimeout(() => reject(new Error('Location timeout')), 20000)
        )
      ]);

      if (mountedRef.current && location?.coords) {
        setUserLocation({
          latitude: location.coords.latitude,
          longitude: location.coords.longitude,
        });
        setLocationMode('auto');
      }
    } catch (error) {
      console.error('Error getting location:', error);
      Alert.alert(
        'Location Error', 
        'Unable to get your location automatically. You can enter it manually.',
        [
          { text: 'OK' },
          { text: 'Enter Manually', onPress: () => setShowLocationModal(true) }
        ]
      );
    } finally {
      if (mountedRef.current) {
        setMapLoading(false);
      }
    }
  }, []);

  // ✅ SAFE GEOCODING
  const geocodeAddress = useCallback(async (address: string) => {
    try {
      const response = await axios.get(
        `https://nominatim.openstreetmap.org/search`,
        {
          params: {
            q: `${address}, India`, // Add India for better results
            format: 'json',
            limit: 1,
            countrycodes: 'in',
            addressdetails: 1,
          },
          headers: {
            'User-Agent': 'Emergency-App/1.0'
          },
          timeout: 10000
        }
      );

      if (response.data && response.data.length > 0) {
        const result = response.data[0];
        return {
          latitude: parseFloat(result.lat),
          longitude: parseFloat(result.lon),
          displayName: result.display_name,
        };
      }
      return null;
    } catch (error) {
      console.error('Geocoding error:', error);
      return null;
    }
  }, []);

  // ✅ SAFE MANUAL LOCATION
  const handleManualLocation = useCallback(async () => {
    if (!manualLocationText.trim()) {
      Alert.alert('Error', 'Please enter a location');
      return;
    }

    setLoading(true);
    try {
      const coordinates = await geocodeAddress(manualLocationText.trim());
      
      if (coordinates && mountedRef.current) {
        setUserLocation({
          latitude: coordinates.latitude,
          longitude: coordinates.longitude,
        });
        setLocationMode('manual');
        setShowLocationModal(false);
        setManualLocationText('');
        Alert.alert('Location Set', `Location set to: ${coordinates.displayName}`);
      } else {
        Alert.alert('Location Not Found', 'Could not find the specified location. Please try a different address.');
      }
    } catch (error) {
      console.error('Manual location error:', error);
      Alert.alert('Error', 'Failed to set location. Please try again.');
    } finally {
      if (mountedRef.current) {
        setLoading(false);
      }
    }
  }, [manualLocationText, geocodeAddress]);

  // ✅ ADVANCED HOSPITAL SEARCH
  const getSpecialtyKeyword = useCallback((condition: EmergencyCondition) => {
    // Advanced keyword mapping with regex support
    const keywords: Record<string, string> = {
      'chest_pain': 'cardio|heart|coronary|vascular|attack',
      'fracture': 'ortho|trauma|bone|fracture|accident|spine', 
      'stroke': 'neuro|brain|stroke|nerve|spine',
      'breathing': 'pulm|respiratory|lung|asthma|chest',
      'bleeding': 'emergency|trauma|critical|accident|urgent',
      'accident': 'trauma|emergency|accident|casualty|urgent',
      'general_physician': 'general|family|internal|physician|health',
      'dermatologist': 'derma|skin|hair|cutaneous|cosmetic'
    };
    return keywords[condition.id] || 'general';
  }, []);

  const toRad = useCallback((value: number) => (value * Math.PI) / 180, []);

  const calculateDistance = useCallback((lat1: number, lon1: number, lat2: number, lon2: number) => {
    const R = 6371;
    const dLat = toRad(lat2 - lat1);
    const dLon = toRad(lon2 - lon1);
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) * Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c;
  }, [toRad]);

  const calculateRelevanceScore = useCallback((tags: any, condition: EmergencyCondition, profile: any) => {
    let score = 0;
    
    const speciality = tags['healthcare:speciality'] || '';
    const specialtyKeywords = getSpecialtyKeyword(condition).split('|');
    
    for (const keyword of specialtyKeywords) {
      if (speciality.toLowerCase().includes(keyword)) {
        score += 10;
      }
    }
    
    const name = (tags.name || '').toLowerCase();
    for (const keyword of specialtyKeywords) {
      if (name.includes(keyword)) {
        score += 5;
      }
    }
    
    if ((condition.id === 'bleeding' || condition.id === 'accident') && 
        (tags.emergency === 'yes' || tags.emergency === 'emergency_ward_entrance')) {
      score += 8;
    }
    
    if (tags.amenity === 'hospital') {
      score += 2;
    }

    // 3. User Medical History Relevance (Personalization)
    if (profile && profile.history && profile.history !== 'None') {
        const historyKeywords = profile.history.toLowerCase().split(/[\s,]+/); 
        for (const word of historyKeywords) {
            if (word.length > 3 && (speciality.toLowerCase().includes(word) || name.includes(word))) {
                score += 5; 
            }
        }
    }
    
    return score;
  }, [getSpecialtyKeyword]);

  const getHospitalSpecialization = useCallback((tags: any, condition: EmergencyCondition) => {
    const speciality = tags['healthcare:speciality'];
    if (speciality) {
      return speciality.charAt(0).toUpperCase() + speciality.slice(1);
    }
    
    if (tags.emergency === 'yes' || tags.emergency === 'emergency_ward_entrance') {
      return 'Emergency Medicine';
    }
    
    return condition.specialization;
  }, []);

  const findNearbyHospitals = useCallback(async (condition: EmergencyCondition) => {
    if (!userLocation) {
      Alert.alert('Error', 'Location not available. Please set your location first.');
      return;
    }

    if (!mountedRef.current) return;

    setLoading(true);
    setSelectedCondition(condition);

    try {
      const { latitude, longitude } = userLocation;
      
      // Radius tiers for dynamic expansion
      const SEARCH_RADII = [10000, 25000, 50000]; // 10km, 25km, 50km

      const executeQuery = async (query: string) => {
           return await Promise.race([
            axios.post(
              'https://overpass-api.de/api/interpreter',
              query,
              {
                headers: { 'Content-Type': 'text/plain' },
                timeout: 30000, // Increased timeout for heavier queries
              }
            ) as Promise<any>,
            new Promise((_, reject) => 
              setTimeout(() => reject(new Error('API timeout')), 35000)
            )
          ]);
      };

      let finalHospitals: any[] = [];
      let usedRadius = 0;
      let isBroadSearch = false;

      // Iterative Search Strategy
      for (const radius of SEARCH_RADII) {
         if (!mountedRef.current) break;
         console.log(`Searching within ${radius/1000}km...`);
         
         const keywords = getSpecialtyKeyword(condition);
         
         // 1. Precise Query (Complex regex)
         // Note: We reduced regex complexity to avoid 504 timeouts
         const preciseQuery = `
          [out:json][timeout:35];
          (
            node["amenity"="hospital"]["healthcare:speciality"~"${keywords}",i](around:${radius},${latitude},${longitude});
            way["amenity"="hospital"]["healthcare:speciality"~"${keywords}",i](around:${radius},${latitude},${longitude});
            node["amenity"="clinic"]["healthcare:speciality"~"${keywords}",i](around:${radius},${latitude},${longitude});
          );
          out center meta;
        `;

        try {
            const response = await executeQuery(preciseQuery);
            if (response.data && response.data.elements && response.data.elements.length > 0) {
                finalHospitals = response.data.elements;
                usedRadius = radius;
                break; 
            }
        } catch (e) { console.log(`Tier 1 search failed for ${radius}:`, e); }
      }

      // 2. Broad Search (Simpler regex or just tags)
      if (finalHospitals.length === 0) {
          console.log("No specialized results found. Starting BROAD search...");
          isBroadSearch = true;
          
          for (const radius of SEARCH_RADII) {
              if (!mountedRef.current) break;
              
              const broadQuery = `
                [out:json][timeout:35];
                (
                  node["amenity"="hospital"](around:${radius},${latitude},${longitude});
                  way["amenity"="hospital"](around:${radius},${latitude},${longitude});
                  node["amenity"="clinic"](around:${radius},${latitude},${longitude});
                );
                out center meta;
              `;
              
              try {
                const response = await executeQuery(broadQuery);
                if (response.data && response.data.elements && response.data.elements.length > 0) {
                    finalHospitals = response.data.elements;
                    usedRadius = radius;
                    break;
                }
            } catch (e) { console.log(`Broad search failed for ${radius}:`, e); }
          }
      }

      // 3. Hail Mary Search (Super Lightweight - High Radius, No details)
      if (finalHospitals.length === 0) {
         console.log("Still no results. Attempting 'Hail Mary' simple search...");
         isBroadSearch = true;
         // Just find ANY node with amenity=hospital, large radius, very simple query
         const hailMaryQuery = `
            [out:json][timeout:15];
            node["amenity"="hospital"](around:50000,${latitude},${longitude});
            out center meta 5;
         `;
         try {
            const response = await executeQuery(hailMaryQuery);
            if (response.data && response.data.elements && response.data.elements.length > 0) {
                 finalHospitals = response.data.elements;
                 usedRadius = 50000;
            }
         } catch(e) { console.log("Hail Mary search failed:", e); }
      }

      if (mountedRef.current) {
         const processedHospitals = finalHospitals
          .filter((element: any) => element.tags) // Basic validation
          .map((element: any) => {
            let lat, lon;
            if (element.lat && element.lon) {
              lat = element.lat;
              lon = element.lon;
            } else if (element.center) {
              lat = element.center.lat;
              lon = element.center.lon;
            } else {
              return null;
            }

            const distance = calculateDistance(latitude, longitude, lat, lon);
            const relevanceScore = calculateRelevanceScore(element.tags, condition, medicalProfile);

            return {
              id: element.id.toString(),
              name: element.tags.name || element.tags.description || 'Unknown Medical Facility',
              address: element.tags['addr:full'] || 
                      `${element.tags['addr:street'] || ''} ${element.tags['addr:city'] || ''}`.trim() ||
                      'Address not available',
              phone: element.tags.phone || element.tags['contact:phone'] || element.tags['mobile'] || null,
              website: element.tags.website || element.tags['contact:website'] || null,
              latitude: lat,
              longitude: lon,
              distance: distance,
              specialization: getHospitalSpecialization(element.tags, condition),
              emergency: element.tags.emergency || 'unknown',
              operator: element.tags.operator || 'Unknown',
              beds: element.tags.beds || null,
              wheelchair: element.tags.wheelchair || 'unknown',
              relevanceScore: relevanceScore,
              isSpecialized: relevanceScore > 5,
            };
          })
          .filter((h: any): h is Hospital => h !== null)
          .sort((a, b) => {
            // Prioritize relevance, then distance
            if (Math.abs(a.relevanceScore - b.relevanceScore) > 2) {
              return b.relevanceScore - a.relevanceScore;
            }
            return a.distance - b.distance;
          })
          .slice(0, 15); // Show top 15 results

        setNearbyHospitals(processedHospitals);

        if (processedHospitals.length > 0) {
            setSelectedHospital(processedHospitals[0]);
            setShowResults(true);
            
            // Helpful Alerts based on search type
            if (isBroadSearch) {
                Alert.alert(
                  'Search Results', 
                  `We couldn't find specific ${condition.name} specialists within ${usedRadius/1000}km, but we found ${processedHospitals.length} valid medical facilities nearby.`
                );
            } else {
                 // Nothing needed here, implicit success
            }
        } else {
            Alert.alert(
                'No Search Results', 
                `We searched up to 50km but couldn't find any medical facilities matching this criteria.\n\nPlease call 108 immediately.`
            );
        }
      }

    } catch (error) {
      console.error('Error finding hospitals:', error);
      if (mountedRef.current) {
        Alert.alert('Search Error', 'Failed to retrieve data. Please obtain internet connection or call 108.');
      }
    } finally {
      if (mountedRef.current) {
        setLoading(false);
      }
    }
  }, [userLocation, getSpecialtyKeyword, calculateDistance, calculateRelevanceScore, getHospitalSpecialization, medicalProfile]);

  // ✅ SAFE ACTION FUNCTIONS
  const callAmbulance = useCallback((phoneNumber: string) => {
    Alert.alert(
      'Emergency Call',
      `Calling ${phoneNumber} for emergency assistance`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Call Now',
          style: 'destructive',
          onPress: () => {
            Linking.openURL(`tel:${phoneNumber}`).catch(err => {
              console.error('Error calling:', err);
              Alert.alert('Error', 'Unable to make call');
            });
          }
        },
      ]
    );
  }, []);

  const callHospital = useCallback((hospital: Hospital) => {
    if (hospital.phone) {
      Alert.alert(
        'Call Hospital',
        `Call ${hospital.name}?`,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Call',
            onPress: () => {
              Linking.openURL(`tel:${hospital.phone}`).catch(err => {
                console.error('Error calling hospital:', err);
                Alert.alert('Error', 'Unable to make call');
              });
            }
          },
        ]
      );
    } else {
      Alert.alert('No Phone', 'Hospital phone number not available');
    }
  }, []);

  const openInGoogleMaps = useCallback((hospital: Hospital) => {
    if (!userLocation) {
      Alert.alert('Error', 'Your location is not available');
      return;
    }

    const url = `https://www.google.com/maps/dir/?api=1&origin=${userLocation.latitude},${userLocation.longitude}&destination=${hospital.latitude},${hospital.longitude}&travelmode=driving`;
    Linking.openURL(url).catch(err => {
      console.error('Error opening maps:', err);
      Alert.alert('Error', 'Unable to open Google Maps');
    });
  }, [userLocation]);

  const shareMedicalData = useCallback((hospital: Hospital) => {
    if (!medicalProfile) {
        Alert.alert('No Profile', 'Please complete your medical profile first.');
        return;
    }

    Alert.alert(
        'Share Medical Info',
        `Send your details to ${hospital.name}?`,
        [
            { text: 'Cancel', style: 'cancel' },
            { 
                text: 'Auto-Dispatch (Demo)', 
                onPress: () => {
                    setLoading(true);
                    // Simulate API latency
                    setTimeout(() => {
                        setLoading(false);
                        Alert.alert(
                            'Dispatch Sent',
                            `Patient Details successfully transmitted to ${hospital.name}.\n\nTransmitted:\n- Name: User\n- Blood: ${medicalProfile.bloodGroup}\n- Condition: ${selectedCondition?.name}`,
                            [{ text: 'OK' }]
                        );
                    }, 1500);
                }
            },
            {
                text: 'Send SMS',
                onPress: () => {
                    const message = `EMERGENCY: I need help. \nCondition: ${selectedCondition?.name}\nBlood Group: ${medicalProfile.bloodGroup}\nAllergies: ${medicalProfile.allergies}\nMy Location: https://maps.google.com/?q=${userLocation?.latitude},${userLocation?.longitude}`;
                    const url = `sms:${hospital.phone || ''}${Platform.OS === 'ios' ? '&' : '?'}body=${encodeURIComponent(message)}`;
                    Linking.openURL(url).catch(() => Alert.alert('Error', 'Cannot open SMS app'));
                }
            }
        ]
    );
  }, [medicalProfile, selectedCondition, userLocation]);

  // ✅ SAFE COMPONENTS
  const MedicalProfileCard = () => {
    if (!medicalProfile) return null;
    const hasIssues = medicalProfile.allergies !== 'None' || medicalProfile.history !== 'None' || (medicalProfile.bloodGroup && medicalProfile.bloodGroup !== 'Unknown');
    if (!hasIssues) return null;

    return (
        <View style={styles.medicalCard}>
            <View style={styles.medicalHeader}>
                <FontAwesome5 name="file-medical" size={20} color="#DC2626" />
                <Text style={styles.medicalTitle}>Medical Alert</Text>
            </View>
            <View style={styles.medicalContent}>
                <View style={{flexDirection:'row', alignItems:'center', marginBottom:5}}>
                    <Text style={styles.medicalLabel}>Blood Group: </Text>
                    <View style={{backgroundColor:'#FEE2E2', paddingHorizontal:8, paddingVertical:2, borderRadius:4}}>
                        <Text style={[styles.medicalValue, {color:'#DC2626', fontWeight:'bold'}]}>{medicalProfile.bloodGroup}</Text>
                    </View>
                </View>
                <Text style={styles.medicalLabel}>Allergies: <Text style={styles.medicalValue}>{medicalProfile.allergies}</Text></Text>
                <Text style={styles.medicalLabel}>History: <Text style={styles.medicalValue}>{medicalProfile.history}</Text></Text>
            </View>
            <Text style={styles.medicalFooter}>* This info will be shared with emergency responders.</Text>
        </View>
    );
  };

  const EmergencyConditionCard = useCallback(({ condition }: { condition: EmergencyCondition }) => (
    <TouchableOpacity
      style={[styles.conditionCard, { borderLeftColor: condition.color }]}
      onPress={() => findNearbyHospitals(condition)}
      disabled={loading}
      activeOpacity={0.7}
    >
      <View style={[styles.conditionIcon, { backgroundColor: condition.color + '20' }]}>
        <FontAwesome5 name={condition.icon} size={20} color={condition.color} />
      </View>
      <View style={styles.conditionInfo}>
        <Text style={styles.conditionName}>{condition.name}</Text>
        <Text style={styles.conditionSpecialty}>{condition.specialization}</Text>
      </View>
      <FontAwesome5 name="chevron-right" size={16} color="#9CA3AF" />
    </TouchableOpacity>
  ), [findNearbyHospitals, loading]);

  const HospitalCard = useCallback(({ hospital, isSelected }: { hospital: Hospital; isSelected: boolean }) => (
    <TouchableOpacity
      style={[styles.hospitalCard, isSelected && styles.selectedHospitalCard]}
      onPress={() => setSelectedHospital(hospital)}
      activeOpacity={0.7}
    >
      <View style={styles.hospitalInfo}>
        <View style={styles.hospitalHeader}>
          <Text style={styles.hospitalName} numberOfLines={2}>{hospital.name}</Text>
          {hospital.isSpecialized && (
            <View style={styles.specializedBadge}>
              <FontAwesome5 name="star" size={10} color="#fff" />
              <Text style={styles.specializedText}>Specialized</Text>
            </View>
          )}
        </View>
        
        <Text style={styles.hospitalAddress} numberOfLines={2}>{hospital.address}</Text>
        <Text style={styles.hospitalSpecialty}>{hospital.specialization}</Text>
        
        <View style={styles.hospitalMeta}>
          <View style={styles.metaItem}>
            <FontAwesome5 name="map-marker-alt" size={12} color="#6B7280" />
            <Text style={styles.metaText}>{hospital.distance.toFixed(1)} km (Direct)</Text>
          </View>
          
          {hospital.beds && (
            <View style={styles.metaItem}>
              <FontAwesome5 name="bed" size={12} color="#6B7280" />
              <Text style={styles.metaText}>{hospital.beds} beds</Text>
            </View>
          )}
          
          {hospital.emergency && hospital.emergency !== 'unknown' && (
            <View style={styles.emergencyBadge}>
              <Text style={styles.emergencyText}>Emergency</Text>
            </View>
          )}
        </View>
      </View>

      <View style={styles.hospitalActions}>
        <TouchableOpacity
            style={styles.actionBtn}
            onPress={() => shareMedicalData(hospital)}
            activeOpacity={0.7}
        >
            <FontAwesome5 name="share-square" size={16} color="#8B5CF6" />
        </TouchableOpacity>

        {hospital.phone && (
          <TouchableOpacity
            style={styles.actionBtn}
            onPress={() => callHospital(hospital)}
            activeOpacity={0.7}
          >
            <FontAwesome5 name="phone" size={16} color="#2563EB" />
          </TouchableOpacity>
        )}
        
        <TouchableOpacity
          style={styles.actionBtn}
          onPress={() => openInGoogleMaps(hospital)}
          activeOpacity={0.7}
        >
          <FontAwesome5 name="directions" size={16} color="#10b981" />
        </TouchableOpacity>
      </View>
    </TouchableOpacity>
  ), [callHospital, openInGoogleMaps, shareMedicalData]);

  // ✅ SAFE MAIN RENDER
  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor="#2563EB" />

      {!showResults ? (
        <>
          {/* Header - NOW STATIC */}
          <View style={[styles.header, { paddingTop: Platform.OS === 'android' ? 50 : 60 }]}>
            <View style={styles.headerRow}>
              <View style={styles.emergencyIconContainer}>
                <FontAwesome5 name="ambulance" size={32} color="#ffffff" />
                <View style={[
                  styles.onlineIndicator,
                  { backgroundColor: hasLocationPermission ? '#10b981' : '#ef4444' }
                ]} />
              </View>

              <View style={styles.titleSection}>
                <Text style={styles.greetingLine}>Emergency Services</Text>
                <Text style={styles.userName}>Find Help Quickly</Text>
              </View>

              <TouchableOpacity 
                style={styles.callBtn} 
                onPress={() => callAmbulance('108')}
                activeOpacity={0.8}
              >
                <FontAwesome5 name="phone" size={20} color="#ffffff" />
              </TouchableOpacity>
            </View>
          </View>

          <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>

          <MedicalProfileCard />

          {/* Location tip card */}
          <View style={styles.tipCard}>
            <View style={styles.tipIconWrap}>
              <FontAwesome5 
                name={userLocation ? "map-marker-alt" : "exclamation-triangle"} 
                color={userLocation ? "#10b981" : "#f59e0b"} 
                size={24} 
              />
            </View>
            <View style={styles.tipContent}>
              <Text style={styles.tipTitle}>Location Status</Text>
              <Text style={styles.tipText}>
                {userLocation 
                  ? `Location ${locationMode === 'auto' ? 'detected' : 'set manually'} - Ready to find hospitals`
                  : mapLoading 
                    ? "Getting your location..."
                    : "Location not available - Set manually"}
              </Text>
            </View>
            {mapLoading && <ActivityIndicator size="small" color="#f97316" style={{ marginLeft: 8 }} />}
          </View>

          {/* Location Actions */}
          <View style={styles.locationActions}>
            <TouchableOpacity
              style={styles.locationActionBtn}
              onPress={getCurrentLocation}
              disabled={loading}
              activeOpacity={0.7}
            >
              <FontAwesome5 name="crosshairs" size={14} color="#2563EB" />
              <Text style={styles.locationActionText}>Use GPS</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.locationActionBtn}
              onPress={() => setShowLocationModal(true)}
              activeOpacity={0.7}
            >
              <FontAwesome5 name="edit" size={14} color="#2563EB" />
              <Text style={styles.locationActionText}>Enter Manually</Text>
            </TouchableOpacity>
          </View>

          {/* Emergency Conditions Section */}
          <View style={styles.conditionsSection}>
            <Text style={styles.sectionTitle}>Select Emergency Condition</Text>
            <Text style={styles.sectionSubtitle}>
              Find specialized hospitals near your location
            </Text>
            {EMERGENCY_CONDITIONS.map((condition) => (
              <EmergencyConditionCard key={condition.id} condition={condition} />
            ))}
          </View>

          {loading && (
            <View style={styles.loadingContainer}>
              <ActivityIndicator size="large" color="#2563EB" />
              <Text style={styles.loadingText}>
                Searching specialized hospitals for {selectedCondition?.specialization}...
              </Text>
            </View>
          )}
          </ScrollView>
        </>
      ) : (
        <View style={styles.mapContainer}>
          <View style={styles.mapHeader}>
            <TouchableOpacity
              style={styles.backButton}
              onPress={() => setShowResults(false)}
              activeOpacity={0.7}
            >
              <FontAwesome5 name="arrow-left" size={20} color="#2563EB" />
            </TouchableOpacity>
            <View>
              <Text style={styles.mapHeaderTitle}>Nearby Hospitals</Text>
              <Text style={styles.mapHeaderSubtitle}>
                {nearbyHospitals.length} Found • {selectedCondition?.specialization}
              </Text>

            </View>
          </View>

          <View style={styles.resultsContainer}>
            <FlatList
              data={nearbyHospitals}
              renderItem={({ item }) => (
                <HospitalCard 
                  hospital={item} 
                  isSelected={selectedHospital?.id === item.id} 
                />
              )}
              keyExtractor={(item) => item.id}
              contentContainerStyle={styles.hospitalList}
              showsVerticalScrollIndicator={false}
            />
          </View>
        </View>
      )}

      {/* Manual Location Modal */}
      <Modal
        visible={showLocationModal}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setShowLocationModal(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Enter Location</Text>
            <Text style={styles.modalSubtitle}>
              Enter your area or city name manually
            </Text>
            
            <TextInput
              style={styles.locationInput}
              placeholder="e.g., Anna Nagar, Chennai"
              value={manualLocationText}
              onChangeText={setManualLocationText}
              autoFocus={true}
            />
            
            <View style={styles.modalActions}>
              <TouchableOpacity 
                style={styles.cancelBtn} 
                onPress={() => setShowLocationModal(false)}
              >
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </TouchableOpacity>
              
              <TouchableOpacity 
                style={[styles.setLocationBtn, loading && styles.disabledBtn]} 
                onPress={handleManualLocation}
                disabled={loading}
              >
                {loading ? (
                  <ActivityIndicator color="#fff" size="small" />
                ) : (
                  <>
                    <FontAwesome5 name="check" size={14} color="#fff" />
                    <Text style={styles.setLocationBtnText}>Set Location</Text>
                  </>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F3F4F6' },
  scrollContent: { paddingBottom: 24 },
  
  // Header
  header: {
    backgroundColor: '#2563EB',
    paddingHorizontal: 24,
    paddingBottom: 32,
    borderBottomLeftRadius: 30,
    borderBottomRightRadius: 30,
    shadowColor: '#2563EB',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.2,
    shadowRadius: 20,
    elevation: 10,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  emergencyIconContainer: {
    position: 'relative',
  },
  onlineIndicator: {
    position: 'absolute',
    bottom: -2,
    right: -2,
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: '#2563EB',
  },
  titleSection: {
    flex: 1,
    marginLeft: 16,
  },
  greetingLine: {
    color: 'rgba(255,255,255,0.8)',
    fontSize: 14,
    fontWeight: '600',
    marginBottom: 4,
  },
  userName: {
    color: '#ffffff',
    fontSize: 20,
    fontWeight: '800',
  },
  callBtn: {
    width: 48,
    height: 48,
    backgroundColor: '#EF4444',
    borderRadius: 24,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 4,
    borderColor: 'rgba(255,255,255,0.2)',
  },

  // Tip Card
  tipCard: {
    flexDirection: 'row',
    backgroundColor: '#fff',
    marginHorizontal: 24,
    marginTop: -24,
    padding: 16,
    borderRadius: 16,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.1,
    shadowRadius: 10,
    elevation: 4,
    marginBottom: 24,
  },
  tipIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#F3F4F6',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 16,
  },
  tipContent: { flex: 1 },
  tipTitle: { fontSize: 14, fontWeight: '700', color: '#1F2937', marginBottom: 2 },
  tipText: { fontSize: 12, color: '#6B7280', lineHeight: 16 },

  // Location Actions
  locationActions: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 16,
    marginBottom: 24,
    paddingHorizontal: 24,
  },
  locationActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#DBEAFE',
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 20,
    gap: 8,
  },
  locationActionText: {
    color: '#2563EB',
    fontWeight: '600',
    fontSize: 14,
  },

  // Conditions
  conditionsSection: { paddingHorizontal: 24 },
  sectionTitle: { fontSize: 20, fontWeight: '800', color: '#1F2937', marginBottom: 8 },
  sectionSubtitle: { fontSize: 14, color: '#6B7280', marginBottom: 20 },
  
  conditionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff',
    padding: 16,
    borderRadius: 16,
    marginBottom: 16,
    borderLeftWidth: 4,
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowRadius: 5,
    elevation: 2,
  },
  conditionIcon: {
    width: 48,
    height: 48,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 16,
  },
  conditionInfo: { flex: 1 },
  conditionName: { fontSize: 16, fontWeight: '700', color: '#1F2937', marginBottom: 4 },
  conditionSpecialty: { fontSize: 12, color: '#6B7280', fontWeight: '500' },

  loadingContainer: {
    alignItems: 'center',
    marginVertical: 20,
  },
  loadingText: {
    marginTop: 12,
    color: '#6B7280',
    fontSize: 14,
  },

  // Map/Results View
  mapContainer: { flex: 1, backgroundColor: '#F9FAFB' },
  mapHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: Platform.OS === 'android' ? 40 : 50,
    paddingHorizontal: 20,
    paddingBottom: 20,
    backgroundColor: '#fff',
    borderBottomWidth: 1,
    borderBottomColor: '#E5E7EB',
  },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#F3F4F6',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 16,
  },
  mapHeaderTitle: { fontSize: 18, fontWeight: '700', color: '#1F2937' },
  mapHeaderSubtitle: { fontSize: 12, color: '#6B7280', marginTop: 2 },
  
  resultsContainer: { flex: 1, padding: 16 },
  hospitalList: { paddingBottom: 20 },
  
  hospitalCard: {
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 16,
    marginBottom: 16,
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowRadius: 5,
    elevation: 2,
    borderWidth: 1,
    borderColor: '#F3F4F6',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  selectedHospitalCard: {
    borderColor: '#2563EB',
    backgroundColor: '#EFF6FF',
  },
  hospitalInfo: { flex: 1, marginRight: 12 },
  hospitalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
    gap: 8,
  },
  hospitalName: {
    fontSize: 16,
    fontWeight: '700',
    color: '#1F2937',
    flex: 1,
  },
  specializedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#2563EB',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 8,
    gap: 2,
  },
  specializedText: {
    fontSize: 10,
    color: '#fff',
    fontWeight: '600',
  },
  hospitalAddress: { 
    fontSize: 13, 
    color: '#6B7280', 
    marginBottom: 2,
    lineHeight: 18,
  },
  hospitalSpecialty: { 
    fontSize: 12, 
    color: '#2563EB', 
    fontWeight: '600', 
    marginBottom: 4 
  },
  hospitalMeta: { 
    flexDirection: 'row', 
    flexWrap: 'wrap', 
    gap: 8,
    alignItems: 'center',
  },
  metaItem: { 
    flexDirection: 'row', 
    alignItems: 'center', 
    gap: 4 
  },
  metaText: { 
    fontSize: 12, 
    color: '#6B7280', 
    fontWeight: '500' 
  },
  emergencyBadge: { 
    backgroundColor: '#ef4444', 
    paddingHorizontal: 6, 
    paddingVertical: 2, 
    borderRadius: 4 
  },
  emergencyText: { 
    fontSize: 10, 
    color: '#fff', 
    fontWeight: '600' 
  },

  hospitalActions: { 
    flexDirection: 'row', 
    gap: 8,
    alignItems: 'center',
  },
  actionBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#E5E7EB',
    alignItems: 'center',
    justifyContent: 'center',
  },

  // Manual Location Modal
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  modalContent: {
    backgroundColor: 'white',
    borderRadius: 16,
    padding: 24,
    elevation: 10,
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowOffset: { width: 0, height: 10 },
    shadowRadius: 20,
  },
  modalTitle: {
    fontSize: 22,
    fontWeight: '700',
    color: '#2563EB',
    textAlign: 'center',
    marginBottom: 8,
  },
  modalSubtitle: {
    fontSize: 14,
    color: '#6B7280',
    textAlign: 'center',
    marginBottom: 24,
    lineHeight: 20,
  },
  locationInput: {
    borderWidth: 2,
    borderColor: '#E5E7EB',
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    fontSize: 16,
    color: '#1F2937',
    marginBottom: 24,
    backgroundColor: '#F9FAFB',
  },
  modalActions: {
    flexDirection: 'row',
    gap: 12,
  },
  cancelBtn: {
    flex: 1,
    paddingVertical: 12,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#D1D5DB',
    borderRadius: 8,
  },
  cancelBtnText: {
    color: '#6B7280',
    fontSize: 16,
    fontWeight: '600',
  },
  setLocationBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#2563EB',
    paddingVertical: 12,
    borderRadius: 8,
    gap: 8,
  },
  setLocationBtnText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
  disabledBtn: {
    opacity: 0.6,
  },

  // Medical Card Styles
  medicalCard: {
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: 12,
    padding: 16,
    marginBottom: 24, // Matches typCard spacing
    marginHorizontal: 24,
  },
  medicalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  medicalTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#B91C1C',
    marginLeft: 8,
  },
  medicalContent: {
    marginBottom: 8,
  },
  medicalLabel: {
    fontSize: 14,
    color: '#7F1D1D',
    marginBottom: 4,
    fontWeight: '600',
  },
  medicalValue: {
    fontWeight: '400',
    color: '#991B1B',
  },
  medicalFooter: {
    fontSize: 12,
    color: '#EF4444',
    fontStyle: 'italic',
  },
});
