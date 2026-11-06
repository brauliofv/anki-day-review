package com.ankidayreview.app

import android.app.Activity
import android.content.Intent
import android.database.sqlite.SQLiteDatabase
import android.net.Uri
import android.os.Bundle
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import java.io.File
import java.io.FileOutputStream

class MainActivity : ComponentActivity() {

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            MaterialTheme {
                Surface(
                    modifier = Modifier.fillMaxSize(),
                    color = MaterialTheme.colorScheme.background
                ) {
                    AnkiDayReviewApp()
                }
            }
        }
    }
}

@Composable
fun AnkiDayReviewApp() {
    val context = LocalContext.current
    var sessionManager by remember { mutableStateOf<ReviewSessionManager?>(null) }
    var currentCardContent by remember { mutableStateOf<AnkiDroidContract.CardContent?>(null) }
    var isReviewing by remember { mutableStateOf(false) }
    var activeDb by remember { mutableStateOf<SQLiteDatabase?>(null) }
    var availableCount by remember { mutableStateOf<Int?>(null) }

    // Launcher para seleccionar la base de datos collection.anki2 usando SAF (Storage Access Framework)
    val filePickerLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.OpenDocument()
    ) { uri: Uri? ->
        if (uri != null) {
            try {
                // Copiamos temporalmente el archivo a la caché local de solo lectura
                val tempFile = File(context.cacheDir, "temp_collection_readonly.anki2")
                context.contentResolver.openInputStream(uri)?.use { input ->
                    FileOutputStream(tempFile).use { output ->
                        input.copyTo(output)
                    }
                }
                
                // Abrir en modo estrictamente de SOLO LECTURA
                val db = SQLiteDatabase.openDatabase(
                    tempFile.absolutePath,
                    null,
                    SQLiteDatabase.OPEN_READONLY
                )
                activeDb = db

                val cutoffMs = AnkiDroidContract.calculateDayCutoffMs()
                val cardIds = AnkiDroidContract.getStudiedCardsToday(db, cutoffMs)
                availableCount = cardIds.size

                if (cardIds.isEmpty()) {
                    Toast.makeText(
                        context,
                        "No se han encontrado tarjetas estudiadas hoy en esta colección.",
                        Toast.LENGTH_LONG
                    ).show()
                } else {
                    sessionManager = ReviewSessionManager(cardIds)
                    val firstCid = sessionManager?.getCurrentCardId()
                    if (firstCid != null) {
                        currentCardContent = AnkiDroidContract.getCardContent(db, firstCid)
                    }
                }
            } catch (e: Exception) {
                Toast.makeText(context, "Error al abrir la colección: ${e.message}", Toast.LENGTH_LONG).show()
            }
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(16.dp),
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        // Encabezado
        Text(
            text = "Anki Day Review",
            fontSize = 24.sp,
            fontWeight = FontWeight.Bold,
            color = MaterialTheme.colorScheme.primary
        )
        Text(
            text = "Repaso adicional seguro sin modificar FSRS ni SM-2",
            fontSize = 12.sp,
            color = Color.Gray,
            modifier = Modifier.padding(bottom = 16.dp)
        )

        if (!isReviewing) {
            // Pantalla de inicio
            Card(
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(12.dp)
            ) {
                Column(
                    modifier = Modifier.padding(16.dp),
                    horizontalAlignment = Alignment.CenterHorizontally
                ) {
                    Text(
                        text = "1. Selecciona tu colección de Anki / AnkiDroid",
                        fontWeight = FontWeight.SemiBold
                    )
                    Spacer(modifier = Modifier.height(8.dp))
                    Button(onClick = { filePickerLauncher.launch(arrayOf("*/*")) }) {
                        Text("Cargar collection.anki2")
                    }

                    if (availableCount != null) {
                        Spacer(modifier = Modifier.height(16.dp))
                        Text(
                            text = "Tarjetas estudiadas hoy: $availableCount",
                            fontSize = 18.sp,
                            fontWeight = FontWeight.Bold,
                            color = if (availableCount!! > 0) Color(0xFF059669) else Color.Red
                        )

                        if (availableCount!! > 0) {
                            Spacer(modifier = Modifier.height(12.dp))
                            Button(
                                onClick = { isReviewing = true },
                                colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF2563EB))
                            ) {
                                Text("Repasar tarjetas de hoy", fontWeight = FontWeight.Bold)
                            }
                        }
                    }
                }
            }
        } else {
            // Pantalla activa de repaso
            val manager = sessionManager
            if (manager != null) {
                Text(
                    text = "Progreso: ${manager.progressText}",
                    fontWeight = FontWeight.Bold,
                    fontSize = 16.sp
                )

                Spacer(modifier = Modifier.height(16.dp))

                Card(
                    modifier = Modifier
                        .fillMaxWidth()
                        .weight(1f),
                    shape = RoundedCornerShape(12.dp),
                    elevation = CardDefaults.cardElevation(defaultElevation = 4.dp)
                ) {
                    Column(
                        modifier = Modifier
                            .fillMaxSize()
                            .padding(20.dp),
                        verticalArrangement = Arrangement.Center,
                        horizontalAlignment = Alignment.CenterHorizontally
                    ) {
                        Text(
                            text = currentCardContent?.question ?: "Cargando pregunta...",
                            fontSize = 20.sp,
                            textAlign = TextAlign.Center,
                            fontWeight = FontWeight.Medium
                        )

                        if (manager.isAnswerRevealed) {
                            HorizontalDivider(
                                modifier = Modifier.padding(vertical = 20.dp),
                                color = Color(0xFF93C5FD)
                            )
                            Text(
                                text = currentCardContent?.answer ?: "Cargando respuesta...",
                                fontSize = 18.sp,
                                textAlign = TextAlign.Center,
                                color = Color(0xFF1E40AF)
                            )
                        }
                    }
                }

                Spacer(modifier = Modifier.height(16.dp))

                // Controles de navegación y revelación (SIN BOTONES AGAIN/HARD/GOOD/EASY)
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Button(
                        onClick = {
                            if (manager.previousCard()) {
                                val cid = manager.getCurrentCardId()
                                if (cid != null && activeDb != null) {
                                    currentCardContent = AnkiDroidContract.getCardContent(activeDb!!, cid)
                                }
                            }
                        },
                        enabled = manager.hasPrevious
                    ) {
                        Text("◀")
                    }

                    if (!manager.isAnswerRevealed) {
                        Button(
                            onClick = { manager.revealAnswer() },
                            colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF2563EB))
                        ) {
                            Text("Mostrar respuesta")
                        }
                    } else {
                        Button(
                            onClick = {
                                if (manager.nextCard()) {
                                    val cid = manager.getCurrentCardId()
                                    if (cid != null && activeDb != null) {
                                        currentCardContent = AnkiDroidContract.getCardContent(activeDb!!, cid)
                                    }
                                } else {
                                    // Fin del repaso
                                    isReviewing = false
                                }
                            },
                            colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF059669))
                        ) {
                            Text(if (manager.hasNext) "Siguiente tarjeta ▶" else "Finalizar repaso")
                        }
                    }

                    Button(
                        onClick = { isReviewing = false },
                        colors = ButtonDefaults.outlinedButtonColors()
                    ) {
                        Text("Salir")
                    }
                }
            }
        }
    }
}
